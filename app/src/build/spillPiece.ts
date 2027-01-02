/**
 * Puts what spilt cocoa left (layer.spill, project.spill) into pictures: a layer's built pieces (so every renderer, the
 * print and the envelope see it) and the card's two textures (render/spillCard.ts).
 */
import { decodeSpill, type SpillGrid, type SpillMap } from '../model/spill';
import { tintAt, type Tint } from '../spill/look';
import type { Sprite } from '../craftbox/canvas';
import { drawnGrip } from './marks/gripParts';
import type { BuiltPiece } from './types';

export interface SpillOpts {
  map: SpillMap;
  buildScale: number;
  /** Build px per mm. */
  pxPerMm: number;
  /** Changes with the map (texture cache key). */
  tag: string;
}

/**
 * Stains the RGBA pixels of a raster whose pixel (0,0) sits at (x, y) in build px. Returns a copy, or null when the
 * stain does not reach it.
 */
function stain<T extends Uint8Array | Uint8ClampedArray>(src: T, x: number, y: number, w: number, h: number, g: SpillGrid, o: SpillOpts, make: (s: T) => T): T | null {
  let out: T | null = null;
  const t: Tint = { mul: [1, 1, 1], add: [0, 0, 0] };
  const jitter = o.pxPerMm / o.buildScale;
  // only where the grid lies
  const i0 = Math.max(0, Math.floor((g.x0 - g.cell) * o.buildScale - x - 2 * o.pxPerMm)), i1 = Math.min(w, Math.ceil((g.x0 + (g.w + 1) * g.cell) * o.buildScale - x + 2 * o.pxPerMm));
  const j0 = Math.max(0, Math.floor((g.y0 - g.cell) * o.buildScale - y - 2 * o.pxPerMm)), j1 = Math.min(h, Math.ceil((g.y0 + (g.h + 1) * g.cell) * o.buildScale - y + 2 * o.pxPerMm));
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const q = 4 * (j * w + i);
      if (!src[q + 3]) continue;
      if (!tintAt(g, (x + i + 0.5) / o.buildScale, (y + j + 0.5) / o.buildScale, (x + i) / o.pxPerMm, (y + j) / o.pxPerMm, jitter, t)) continue;
      out ??= make(src);
      for (let c = 0; c < 3; c++) out[q + c] = src[q + c] * t.mul[c] + t.add[c];
    }
  return out;
}

export function spillPieces(pieces: BuiltPiece[], o: SpillOpts): BuiltPiece[] {
  const g = decodeSpill(o.map);
  return pieces.map((p) => {
    // foil and plastic take nothing
    if (p.paper.metallic) return p;
    const data = stain(p.albedo.data as Uint8ClampedArray, p.x, p.y, p.width, p.height, g, o, (s) => new Uint8ClampedArray(s));
    // (a drawing is laid anew from what its pens left: that is stained as well)
    const grip = data && drawnGrip(p), full = grip && stain(grip.rgba, p.x, p.y, p.width, p.height, g, o, (s) => new Uint8ClampedArray(s));
    return data ? { ...p, ...(grip && full ? { ink: { ...p.ink!, grip: { ...grip, rgba: full } } } : {}), albedo: { width: p.width, height: p.height, data }, version: `${p.version}:${o.tag}` } : p;
  });
}

export function spillSprite(sprite: Sprite, o: SpillOpts): Sprite {
  const alb = stain(sprite.alb as Uint8Array, sprite.x0, sprite.y0, sprite.w, sprite.h, decodeSpill(o.map), o, (s) => new Uint8Array(s));
  return alb ? { ...sprite, alb } : sprite;
}

/**
 * What the stain multiplies the colour by, over the same pixels, as a picture (white = clean). For whoever must tell the
 * cocoa from the ink under it (the fifty years view ages the ink and leaves the cocoa brown).
 */
export function stainTint(x: number, y: number, w: number, h: number, o: SpillOpts): Uint8ClampedArray | null {
  const g = decodeSpill(o.map);
  const out = new Uint8ClampedArray(w * h * 4).fill(255);
  const t: Tint = { mul: [1, 1, 1], add: [0, 0, 0] };
  const jitter = o.pxPerMm / o.buildScale;
  let any = false;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!tintAt(g, (x + i + 0.5) / o.buildScale, (y + j + 0.5) / o.buildScale, (x + i) / o.pxPerMm, (y + j) / o.pxPerMm, jitter, t)) continue;
      const q = 4 * (j * w + i);
      for (let c = 0; c < 3; c++) out[q + c] = t.mul[c] * 255;
      any = true;
    }
  return any ? out : null;
}

/** The card's own stain as two pictures of w x h texels: what its colour is multiplied by, and what is added. */
export function bakeCardSpill(map: SpillMap, w: number, h: number, texelsPerPx: number, pxPerMm: number): { mul: Uint8ClampedArray; add: Uint8ClampedArray } {
  const g = decodeSpill(map);
  const mul = new Uint8ClampedArray(w * h * 4).fill(255);
  const add = new Uint8ClampedArray(w * h * 4);
  const t: Tint = { mul: [1, 1, 1], add: [0, 0, 0] };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!tintAt(g, (i + 0.5) / texelsPerPx, (j + 0.5) / texelsPerPx, i / pxPerMm, j / pxPerMm, pxPerMm / texelsPerPx, t)) continue;
      const q = 4 * (j * w + i);
      for (let c = 0; c < 3; c++) {
        mul[q + c] = t.mul[c] * 255;
        add[q + c] = t.add[c];
      }
    }
  return { mul, add };
}
