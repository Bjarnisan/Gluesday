/**
 * The world pass of Renderer.present(): everything render-desk needs for one frame, as PURE functions (no GL, no
 * clock; unit-tested in __tests__/deskPass.test.ts). Lane W1 of docs/ZOOM_TEXTURES.md.
 *
 *   surfaceForView   the WorkSurface the frame is drawn with: the one the viewport passed (workSurfaceView.ts), or, when
 *                    it is missing or belongs to another card size, the one the project's own canvas asks for
 *   deskLightFor     the rig light of the project turned into the desk's key + ambient (Q8: direction from the rig,
 *                    colour tinted 50 %, the old desk brightness kept; Render view off hands in the work light)
 *   deskFrameUniforms  deskUniforms() of the surface, view and light, with the shadow caster of the picture
 */
import type { LightInfo } from './contracts';
import { DESK_WORK_LIGHT, deskUniforms, type DeskLight, type DeskUniformValue } from './shaders/desk';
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
}

/**
 * The uniforms of render-desk for one frame. The shadow caster (u_cardRect) is the whole picture when the viewport
 * shows it lying on the desk (a card, a scanner surround, an instant-photo print), and the card itself when the render
 * carries its own table (the table margin is drawn by the card composite and fades into the desk).
 */
export function deskFrameUniforms(a: DeskFrameArgs): Record<string, DeskUniformValue> {
  const k = a.canvas.dpi / 25.4;
  const u = deskUniforms(a.spec, { zoom: a.zoom, dpr: a.dpr, panX: a.panX, panY: a.panY, pxPerMm: k, vpW: a.vpW, vpH: a.vpH }, a.light);
  if (!a.tableInRender) {
    const fr = a.frameRect;
    u.u_cardRect = [fr[0] / k, fr[1] / k, fr[2] / k, fr[3] / k];
  }
  return u;
}
