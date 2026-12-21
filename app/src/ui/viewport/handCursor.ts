/**
 * Hand cursors by tool and skill (SKL-60..64, pure and headless-testable).
 *
 * handCursorSpec(tool, skill): an SVG data-URI cursor image + its hot-spot. The hot-spot is the SAME at every skill
 * (SKL-64: precision is never compromised); skill only changes the drawing: chunky crayon-thick strokes and a bigger
 * image at Daycare, a thin precise line at God-like.
 *
 * handWobble(skill, t, seed): a small deterministic offset (px) for an on-canvas pointer INDICATOR (a drawn marker,
 * never the click point and never the CSS cursor): up to ~3 px at Daycare, none at God-like (beyondHumanScale).
 *
 * `skill` is a ladder value 0..1 (model/skill.ts), not a look.cut.skill read.
 */
import { beyondHumanScale } from '../../model/skill';

export type HandTool = 'scissors' | 'knife' | 'glue' | 'hand';
export const HAND_TOOLS: readonly HandTool[] = ['scissors', 'knife', 'glue', 'hand'];

export interface HandCursorSpec {
  tool: HandTool;
  /** Image side in CSS px (square). */
  size: number;
  /** Hot-spot in image px; identical at every skill. */
  hotspot: readonly [number, number];
  /** The cursor image as an SVG data URI. */
  dataUri: string;
  /** Ready for the CSS `cursor` property: url(...) x y, fallback. */
  css: string;
}

const cursorCache = new Map<string, string>();
/**
 * The inline CSS cursor for a viewport tool at a skill, or undefined when the tool has no hand cursor (the CSS class
 * stays the fallback). Memoised per tool and skill rounded to 0.05.
 */
export function handCursorCss(tool: string, skill: number): string | undefined {
  const hand = VIEWPORT_HAND_TOOL[tool];
  if (!hand) return undefined;
  const q = Math.round(clamp01(skill) * 20) / 20;
  const key = `${hand}:${q}`;
  let css = cursorCache.get(key);
  if (!css) {
    css = handCursorSpec(hand, q).css;
    cursorCache.set(key, css);
  }
  return css;
}
/** Viewport tool id -> hand cursor. The glue tool is absent on purpose: its own ring is its pointer (cursor: none). */
const VIEWPORT_HAND_TOOL: Record<string, HandTool | undefined> = { lasso: 'scissors', knife: 'knife', pan: 'hand' };

const clamp01 =(v: number): number => (Number.isFinite(v) ? (v < 0 ? 0 : v > 1 ? 1 : v) : 0);

/** Hot-spots at the 32 px design size (the tip of each tool); scaled with the image. */
const HOT32: Record<HandTool, readonly [number, number]> = {
  scissors: [3, 3],
  knife: [3, 29],
  glue: [4, 28],
  hand: [8, 3],
};
const FALLBACK: Record<HandTool, string> = { scissors: 'crosshair', knife: 'crosshair', glue: 'crosshair', hand: 'grab' };

/** Image side: 40 px at Daycare down to 32 at God-like. */
export const handCursorSize = (skill: number): number => Math.round(40 - 8 * clamp01(skill));
/** Stroke width in the 32 design units: 3.2 (crayon) down to 1.2 (fine). */
export const handCursorStroke = (skill: number): number => Math.round((3.2 - 2 * clamp01(skill)) * 100) / 100;

function shapes(tool: HandTool): string {
  switch (tool) {
    case 'scissors':
      return "<circle cx='24' cy='10' r='4'/><circle cx='10' cy='24' r='4'/><path d='M21 12.5 L3 3 M12.5 21 L3 3' fill='none'/>";
    case 'knife':
      return "<path d='M3 29 L22 8 L26 12 Z'/><path d='M22 8 L28 2 L30 4 L26 12' />";
    case 'glue':
      return "<path d='M4 28 L8 22 L12 26 Z'/><rect x='10' y='8' width='9' height='15' rx='2' transform='rotate(40 14 15)'/>";
    case 'hand':
      return "<path d='M8 3 L8 15 L5 12 L3 14 L9 24 L20 24 L25 14 L25 8 L22 8 L22 12 L20 12 L20 6 L17 6 L17 11 L14 11 L14 5 L11 5 L11 15 L8 15 Z'/>";
  }
}

export function handCursorSpec(tool: HandTool, skill: number): HandCursorSpec {
  const s = clamp01(skill);
  const size = handCursorSize(s);
  const k = size / 32;
  const sw = handCursorStroke(s);
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 32 32'>` +
    `<g fill='#fffdf6' stroke='#2a2622' stroke-width='${sw}' stroke-linejoin='round' stroke-linecap='round'>${shapes(tool)}</g></svg>`;
  const dataUri = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  const hotspot = [Math.round(HOT32[tool][0] * k), Math.round(HOT32[tool][1] * k)] as const;
  return { tool, size, hotspot, dataUri, css: `url("${dataUri}") ${hotspot[0]} ${hotspot[1]}, ${FALLBACK[tool]}` };
}

/** The hand cursor spec for a viewport tool at a skill (skill rounded to 0.05), or undefined when the tool has none. */
export function handSpecForTool(tool: string, skill: number): HandCursorSpec | undefined {
  const hand = VIEWPORT_HAND_TOOL[tool];
  return hand ? handCursorSpec(hand, Math.round(clamp01(skill) * 20) / 20) : undefined;
}

/** The sprite never strays further than this from the true pointer (px, per axis). */
export const HAND_SPRITE_MAX_PX = 1.5;
/** How long (ms) the sprite keeps jittering after the pointer last moved. */
export const HAND_SPRITE_IDLE_MS = 160;

/** Does the jittering sprite replace the plain CSS cursor? Only when the hand shakes (not God-like) and motion is allowed. */
export const handSpriteActive = (skill: number, reducedMotion: boolean): boolean => !reducedMotion && handWobbleAmplitude(skill) > 0;

/** Sprite offset in px: handWobble scaled so Daycare reaches +-1.5 px, clamped, exactly 0 at God-like. */
export function handSpriteOffset(skill: number, t: number, seed: number): { dx: number; dy: number } {
  const w = handWobble(skill, t, seed);
  const c = (v: number): number => Math.max(-HAND_SPRITE_MAX_PX, Math.min(HAND_SPRITE_MAX_PX, v * 0.5)) + 0;
  return { dx: c(w.dx), dy: c(w.dy) };
}

/** Largest wobble radius in px: 3 at Daycare, shrinking with skill, zero at God-like. */
export const handWobbleAmplitude = (skill: number): number => 3 * (1 - clamp01(skill)) * beyondHumanScale(skill);

/** Deterministic hand shake offset in px at time t (seconds): two incommensurate sines per axis with seed phases. */
export function handWobble(skill: number, t: number, seed: number): { dx: number; dy: number } {
  const a = handWobbleAmplitude(skill);
  if (a === 0) return { dx: 0, dy: 0 };
  const p = (n: number): number => (Math.sin((seed + 1) * 12.9898 + n * 78.233) * 43758.5453) % 1;
  const ph = (n: number): number => Math.abs(p(n)) * Math.PI * 2;
  const dx = 0.6 * Math.sin(5.1 * t + ph(1)) + 0.4 * Math.sin(8.7 * t + ph(2));
  const dy = 0.6 * Math.sin(4.3 * t + ph(3)) + 0.4 * Math.sin(9.3 * t + ph(4));
  return { dx: dx * a, dy: dy * a };
}
