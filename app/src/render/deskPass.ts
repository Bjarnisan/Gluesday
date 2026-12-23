/**
 * The world pass of Renderer.present(): everything render-desk needs for one frame, as PURE functions (no GL, no
 * clock; unit-tested in __tests__/deskPass.test.ts). Lane W1 of docs/ZOOM_TEXTURES.md.
 *
 *   surfaceForView   the WorkSurface the frame is drawn with: the one the viewport passed (workSurfaceView.ts), or, when
 *                    it is missing or belongs to another card size, the one the project's own canvas asks for
 *   deskLightFor     the rig light of the project turned into the desk's key + ambient (Q8: direction from the rig,
 *                    colour tinted 50 %, the old desk brightness kept; Render view off hands in the work light)
 *   deskFrameUniforms  deskUniforms() of the surface, view and light, with the shadow caster of the picture
 *   deskCaptureFor   the capture finishing of the desk (owner answer zoom-desk-capture, "Desk gets the camera look"): noise, tone
 *                    and white balance of the project's capture, taken from the same captureUniforms() the card uses. Lens parts
 *                    (vignette, blur, glow, chromatic aberration, light leaks, stamps, borders) do NOT reach the desk: the chosen
 *                    default for now. OFF in the working view (Render off), for exports (the export path never draws the desk) and
 *                    whenever the capture is the identity (a Clean capture without grain).
 */
import type { CaptureSettings } from '../model/types';
import type { LightInfo } from './contracts';
import { GRAIN_CAL, captureUniforms, type CaptureUniforms } from './capture/uniforms';
import type { ToneCurve, ToneParams } from './capture/toneLut';
import { DESK_CAPTURE_OFF, DESK_CARD_REST_MM, DESK_WORK_LIGHT, deskUniforms, type DeskCapture, type DeskLight, type DeskUniformValue } from './shaders/desk';
import { workSurfaceForCanvas, type WorkSurface } from './workSurface';

/** What the old fixed desk reached on a flat surface facing the light: 0.82 dim x about 1.03 lit (keeps the picture's overall brightness). */
export const DESK_FLAT_LEVEL = 0.85;
/** How much of the project light's colour the desk takes (Q8: 50 %, the desk stays a neutral surface). */
export const DESK_LIGHT_TINT = 0.5;
/** The key irradiance never exceeds this (a grazing lamp would otherwise blow the flat desk out: irradiance = level x share / sin(elevation)). */
export const DESK_KEY_MAX = 2.5;
/** Same floor the shader uses for its slope (a lamp lower than about 12 degrees reads as 12 degrees). */
export const DESK_MIN_LAMP_Z = 0.2;

/** The card size in millimetres of a canvas. */
export function canvasMm(canvas: { widthPx: number; heightPx: number; dpi: number }): { w: number; h: number } {
  const k = 25.4 / canvas.dpi;
  return { w: canvas.widthPx * k, h: canvas.heightPx * k };
}

/**
 * The surface to draw: `spec` when it was made for this card size (within 0.01 mm), else the Kraft look's surface for
 * the canvas (an engine used without a viewport, a stale spec for one frame after a canvas change).
 */
export function surfaceForView(spec: WorkSurface | undefined, canvas: { widthPx: number; heightPx: number; dpi: number }): WorkSurface {
  const mm = canvasMm(canvas);
  if (spec && Math.abs(spec.card.w - mm.w) < 0.01 && Math.abs(spec.card.h - mm.h) < 0.01) return spec;
  return workSurfaceForCanvas(canvas, spec?.handed ?? 'right', spec?.look ?? 'kraft');
}

function lum(c: readonly number[]): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** A colour reduced to unit luminance and pulled 50 % towards white: the part of the lamp's colour the desk shows. */
function tint(c: readonly number[] | undefined): [number, number, number] {
  const l = c ? lum(c) : 0;
  if (!c || !(l > 1e-6)) return [1, 1, 1];
  const t = DESK_LIGHT_TINT;
  return [1 + t * (c[0] / l - 1), 1 + t * (c[1] / l - 1), 1 + t * (c[2] / l - 1)];
}

/**
 * The desk's light from the project's LightInfo (computeLight: the classic lamp, or the collapsed key of a rig; the
 * working view's WORK_LIGHTING when the Render view is off). The direction is the lamp's (so the shadows of the card
 * and the mat fall where the pieces' shadows fall); the key / ambient split is the lamp's, scaled so that a flat
 * surface facing the lamp reaches DESK_FLAT_LEVEL whatever the exposure; the colours are tinted 50 %.
 */
export function deskLightFor(li: Pick<LightInfo, 'dir' | 'color' | 'ambient' | 'intensity' | 'ambientColor'> | null | undefined): DeskLight {
  if (!li) return DESK_WORK_LIGHT;
  let [x, y, z] = li.dir;
  const n = Math.hypot(x, y, z);
  if (!(n > 1e-6) || !Number.isFinite(n)) return DESK_WORK_LIGHT;
  x /= n;
  y /= n;
  z /= n;
  const zc = Math.max(z, DESK_MIN_LAMP_Z);
  const direct = Math.max(0, li.intensity) * Math.max(z, 0);
  const amb = Math.max(0, li.ambient);
  const total = Math.max(direct + amb, 0.05);
  const share = Math.min(1, direct / total);
  const key = Math.min(DESK_KEY_MAX, (DESK_FLAT_LEVEL * share) / zc);
  const kc = tint(li.color);
  const ac = tint(li.ambientColor);
  const ambient = DESK_FLAT_LEVEL * (1 - share);
  return {
    dir: [x, y, Math.max(z, 0.05)],
    col: [kc[0] * key, kc[1] * key, kc[2] * key],
    amb: [ac[0] * ambient, ac[1] * ambient, ac[2] * ambient],
    dist: DESK_WORK_LIGHT.dist,
  };
}

/**
 * The light the mat is painted with for a saved picture (deskSheet.ts paintMatUnder): white, from where the project's lamp stands, as much of
 * it direct as there; what lies flat comes out as its own colour. The table pass then lights that picture as it lights every table.
 */
export function plainLightFrom(li: Pick<LightInfo, 'dir' | 'ambient' | 'intensity'>): DeskLight {
  const n = Math.hypot(...li.dir) || 1, [x, y, z] = li.dir.map((v) => v / n), zc = Math.max(z, DESK_MIN_LAMP_Z);
  const direct = Math.max(0, li.intensity) * Math.max(z, 0), share = direct / Math.max(direct + Math.max(0, li.ambient), 0.05);
  const key = share / zc, amb = 1 - share;
  return { dir: [x, y, Math.max(z, 0.05)], col: [key, key, key], amb: [amb, amb, amb], dist: DESK_WORK_LIGHT.dist };
}

// ---------------------------------------------------------------------------------------------------------------------
// The capture finishing of the desk
// ---------------------------------------------------------------------------------------------------------------------

const SD_TRI = 1 / Math.sqrt(6);
const SD_UNI = 1 / Math.sqrt(12);
/** Below this a gain / saturation / amplitude counts as "not there" (the working view is exactly 1). */
const CAP_EPS = 1e-4;

/**
 * The card's tone curve (toneLut.ts toneEncoded) reduced to the five numbers the desk shader evaluates: S-curve strength s,
 * black lift lo, scale k, shoulder sh (0 none, 1 from 0.86, 2 the white shoulder from 0.90), and the fade a + b * y. Exact for the camera, the scanner levels, a film stock's
 * print curve (S, black, push contrast, fade), the phone's lifted shadows and the instant print's range. Not carried to the
 * desk: the per-channel parts (cross-process, push's green-cyan blacks, the instant print's tints) and the instant print's
 * shoulder from 0.75; the colour scan's clip is a plain clamp on the desk.
 */
export function deskToneFit(curve: ToneCurve, p: ToneParams): { tone: [number, number, number, number]; tone2: [number, number, number]; contrast: number } {
  const fade: [number, number] = [0.1 * p.fade, 1 - 0.18 * p.fade];
  switch (curve) {
    case 'camera':
      return { tone: [0.18, 0.012, 0.975, 2], tone2: [0, 1, 0], contrast: 1 };
    case 'scanner':
      return { tone: [0, -0.015 / 0.94, 1 / 0.94, 1], tone2: [0, 1, 0], contrast: 1 };
    case 'scanClip':
      return { tone: [0, -0.015 / 0.925, 1 / 0.925, 0], tone2: [0, 1, 0], contrast: 1 };
    case 'film':
      return { tone: [p.s, p.black, 1 - p.black, 1], tone2: [fade[0], fade[1], 0], contrast: 1 + 0.12 * p.push };
    case 'instant':
      return { tone: [0.15, 0.07, 0.84, 0], tone2: [fade[0], fade[1], 0], contrast: 1 };
    case 'phone':
      return { tone: [p.s, p.black, 1 - p.black, 2], tone2: [0, 1, p.lift], contrast: 1 };
    default:
      return { tone: [0, 0, 1, 0], tone2: [0, 1, 0], contrast: 1 };
  }
}

/** The linear saturation of a capture matrix (satMat / monoMat of uniforms.ts, column-major; identity = 1, mono = 0). */
function matSaturation(m: readonly number[]): number {
  if (m.length < 2) return 1;
  if (m[0] === m[1]) return 0;
  return 1 - m[1] / 0.2126;
}

/** The desk's finishing from a CaptureUniforms (pure: the heart of deskCaptureFor, tested without a project). */
export function deskCaptureFromUniforms(u: CaptureUniforms): DeskCapture {
  // sensor noise per device pixel. Camera / clean / scanner: the card's own amplitudes (already sqrt(scale) law). Film grain and
  // phone noise are textures on the card (physical grain size); on the desk they are the same sd at mid-grey as fine per-pixel noise.
  let noise: [number, number, number, number] = [u.noise[0], u.noise[1], u.noise[2], 0];
  let shape: [number, number, number, number] = [u.nShape[0], u.nShape[1], u.nShape[2], u.nShape[3]];
  if (u.fg[0] > 0 && u.copy[0] === 0) {
    const lsd = u.fg[0] / GRAIN_CAL;
    noise = [0, lsd / SD_TRI, (0.25 * lsd) / SD_UNI, 0];
    shape = [1, 0, 1, 0.5];
  }
  const fit = deskToneFit(u.curve, u.tone);
  const sat = matSaturation(u.mat) * u.satEnc;
  const grade: [number, number, number] = [Math.pow(Math.max(u.grade[0], 0), 1 / 2.2), Math.pow(Math.max(u.grade[1], 0), 1 / 2.2), Math.pow(Math.max(u.grade[2], 0), 1 / 2.2)];
  const toneDefault = fit.tone[0] === 0 && fit.tone[1] === 0 && fit.tone[2] === 1 && fit.tone2[0] === 0 && fit.tone2[1] === 1 && fit.tone2[2] === 0 && fit.contrast === 1;
  const identity =
    toneDefault &&
    Math.abs(sat - 1) < CAP_EPS &&
    u.wb.every((v) => Math.abs(v - 1) < CAP_EPS) &&
    grade.every((v) => Math.abs(v - 1) < CAP_EPS) &&
    noise[0] + noise[1] + noise[2] < CAP_EPS;
  if (identity) return DESK_CAPTURE_OFF;
  return {
    misc: [1, fit.contrast, 0, 0],
    tone: fit.tone,
    tone2: [fit.tone2[0], fit.tone2[1], sat, fit.tone2[2]],
    wb: [u.wb[0], u.wb[1], u.wb[2]],
    grade,
    noise,
    shape,
  };
}

export interface DeskCaptureArgs {
  /** The capture the card is drawn with (renderedCapture(project)). */
  capture: CaptureSettings;
  /** The rig of computeLight(project); without one the desk is not finished. */
  rig: Pick<NonNullable<LightInfo['rig']>, 'sceneWhite' | 'mWhite' | 'classic' | 'finishWbS' | 'lampFalloff'> | undefined;
  /** Unit vector towards the light (canvas axes). */
  lightDir: readonly number[];
  /** The project is the working view (Render off): the desk stays plain. */
  working: boolean;
  zoom: number;
  dpr: number;
  canvas: { widthPx: number; heightPx: number; dpi: number };
  /** model/capture.ts legacyLook(project.finish): an old capture-less file's own look. */
  legacy: { mode: string; vignette: number; grain: number } | null;
}

/**
 * The capture finishing of the desk for one frame. The viewport at zoom Z (device ratio d) matches an export at scale Z x d, so
 * the noise follows captureUniforms at that scale (constant sd per output pixel: fine at high zoom, RND-142). Always OFF for the
 * working view; exports never call this (the export path draws no desk).
 */
export function deskCaptureFor(a: DeskCaptureArgs): DeskCapture {
  if (a.working || !a.rig) return DESK_CAPTURE_OFF;
  const scale = Math.max(1e-3, a.zoom * a.dpr);
  const u = captureUniforms(a.capture, {
    scale, pxPerMm: a.canvas.dpi / 25.4, frameW: a.canvas.widthPx * scale, maxH: 0, cardH: 0, lampFalloff: a.rig.lampFalloff,
    finishWbS: a.rig.finishWbS, lightDir: a.lightDir, sceneWhite: a.rig.sceneWhite, mWhite: a.rig.mWhite, classic: a.rig.classic, seed: 0, legacy: a.legacy,
  });
  return deskCaptureFromUniforms(u);
}

export interface DeskFrameArgs {
  spec: WorkSurface;
  /** CSS px per canvas px, pan in CSS px (y from the top), device pixel ratio, viewport in device px. */
  zoom: number;
  panX: number;
  panY: number;
  dpr: number;
  vpW: number;
  vpH: number;
  canvas: { widthPx: number; heightPx: number; dpi: number };
  /** The picture's rectangle in canvas px (RenderResult.frameRect). */
  frameRect: readonly [number, number, number, number];
  /** The render already contains the table: the card casts no shadow on the desk (its margin fades into it). */
  tableInRender: boolean;
  light: DeskLight;
  /** The capture finishing (deskCaptureFor); absent = the plain desk. */
  capture?: DeskCapture;
  /** How high the edge of the card stands (sheet/sheet.ts rimOf), when it is the card's own edge that lies on the desk. */
  rim?: readonly number[];
}

/**
 * The uniforms of render-desk for one frame. The shadow caster (u_cardRect) is the whole picture when the viewport
 * shows it lying on the desk (a card, a scanner surround, an instant-photo print), and the card itself when the render
 * carries its own table (the table margin is drawn by the card composite and fades into the desk).
 */
export function deskFrameUniforms(a: DeskFrameArgs): Record<string, DeskUniformValue> {
  const k = a.canvas.dpi / 25.4;
  const u = deskUniforms(a.spec, { zoom: a.zoom, dpr: a.dpr, panX: a.panX, panY: a.panY, pxPerMm: k, vpW: a.vpW, vpH: a.vpH }, a.light, undefined, a.rim ? DESK_CARD_REST_MM : undefined, a.capture);
  if (a.rim) for (let i = 0; i < 4; i++) u[`u_rim${i}`] = a.rim.slice(4 * i, 4 * i + 4);
  if (!a.tableInRender) {
    const fr = a.frameRect;
    u.u_cardRect = [fr[0] / k, fr[1] / k, fr[2] / k, fr[3] / k];
  }
  return u;
}
