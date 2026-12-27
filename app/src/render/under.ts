/**
 * What lies under the piece that is being moved, kept as a picture. While one layer changes from frame to frame (a drag, letters being
 * typed) the card and the layers below it come out exactly as they did a moment ago: Renderer.drawScene puts them back and draws only
 * from that layer on. The kept picture is the scene targets themselves (colour and height, bit for bit), so nothing can look different.
 *
 * This file: which layers may be left out (pure). A layer may only be kept when nothing above it has a say in how it is drawn:
 *   - hot glue strokes are pressed flat by what lies on them: neither they nor anything after them is kept
 *   - writing on a piece is drawn with that piece, whatever its own place in the stack
 *   - loose letters are several entries of one layer: never split
 * A crumpled card is never kept (its folds run through the whole stack).
 */
import type { RenderInput, RenderLayer } from './contracts';
import type { RenderTarget } from './glkit';

/** The scene with the card and `at` layers in it. */
export interface Under {
  at: number;
  colour: RenderTarget;
  height: RenderTarget;
  /** The tape strips among them (their overlaps with later strips are drawn darker). */
  tape: unknown;
  /** What the renderer knew about the card itself when it was drawn (its outline, its corner), and the card's textures it goes with. */
  card: unknown;
  cardOf: number;
}

/** What the last scene in a frame was drawn from. */
export interface Drawn {
  base: unknown[];
  layers: readonly RenderLayer[];
}

/** Nobody has needed it for so long (ms): its memory goes back. */
export const UNDER_LINGER_MS = 2500;
/**
 * With it all targets together stay below this (gate G10, tests/zoom/memory.mjs, allows 512 MB for a moment: the owner, 25 Dec 2026).
 * On a computer that says it has 4 GB or less they stay below the 200 MB of before.
 */
export const underRoom = (gb = (globalThis as { navigator?: { deviceMemory?: number } }).navigator?.deviceMemory): number => (gb !== undefined && gb <= 4 ? 196 : 480) * 1024 * 1024;
export const UNDER_MAX_BYTES = underRoom();
/** All targets together at rest (gate G10): what is only kept in case it is wanted again goes back where they hold more. */
export const AT_REST_MAX_BYTES = 150 * 1024 * 1024;
/** ... but a picture as small as this is always kept: a torn card's own textures alone can be near the limit. */
export const UNDER_SMALL_BYTES = 16 * 1024 * 1024;

export const sameLayer = (a: RenderLayer, b: RenderLayer): boolean => {
  if (a.layer !== b.layer || a.built !== b.built || a.baseHeightMm !== b.baseHeightMm || a.elevationMm !== b.elevationMm || a.ownEdge !== b.ownEdge) return false;
  for (let i = 0; i < 9; i++) if (a.layerMatrix[i] !== b.layerMatrix[i]) return false;
  return true;
};

/** How many layers from the bottom are the same in both. */
export function sameBelow(a: readonly RenderLayer[], b: readonly RenderLayer[]): number {
  let n = 0;
  while (n < a.length && n < b.length && sameLayer(a[n], b[n])) n++;
  return n;
}

/** The most layers, `n` or fewer, that can be kept (see above). */
export function cutBelow(layers: readonly RenderLayer[], n: number): number {
  let cut = Math.min(n, layers.length);
  const hot = layers.findIndex((l) => l.layer.kind === 'glue' && l.layer.glue === 'hot-glue');
  if (hot >= 0) cut = Math.min(cut, hot);
  // each of the two can move the cut down past the other's bound: until it stands still
  for (let was = -1; was !== cut; ) {
    was = cut;
    while (cut > 0 && cut < layers.length && layers[cut].layer.id === layers[cut - 1].layer.id) cut--;
    for (let j = cut; j < layers.length; j++)
      for (const p of layers[j].built?.pieces ?? []) {
        const on = p.ink?.on;
        const host = on ? layers.findIndex((l) => l.layer.id === on.id) : -1;
        if (host >= 0 && host < cut) cut = host;
      }
  }
  return cut;
}

/** Whether a scene of this card may be kept in parts at all. */
export const keepsUnder = (input: RenderInput): boolean => !input.project.crease;
