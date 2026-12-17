/**
 * Generic letter backings: 'outline' (a contrasting offset layer cut around each letter) and
 * 'chip' (each letter mounted on a small hand-cut card rectangle).
 */
import type { PieceSource, Ring } from '../build/types';
import type { Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { autoBackingColor } from './printFonts';
import { type LetterEnv, type PlacedGlyph, luminance, paperThicknessMm, pieceFromMask, pieceFromRings, pieceLook, unionMask } from './common';
import { applyMat, offsetMask, orientCW } from './geom';
import type { FontImpl } from './layout';

/** Outline width as a fraction of the cap height. */
export const OUTLINE_GROW = 0.1;

/**
 * One backing paper for the whole layer (a crafter cuts all backings from the same sheet):
 * cream unless most letters are light, then a dark green card.
 */
export function layerBackingColor(glyphs: PlacedGlyph[], env: LetterEnv): string {
  if (env.layer.backingColor) return env.layer.backingColor;
  if (!glyphs.length) return '#fbf8f1';
  const light = glyphs.filter((g) => luminance(g.color) > 0.55).length;
  return light * 2 > glyphs.length ? autoBackingColor('#ffffff') : autoBackingColor('#000000');
}

export function genericBackings(glyphs: PlacedGlyph[], font: FontImpl, env: LetterEnv, mode: 'chip' | 'outline'): PieceSource[] {
  const out: PieceSource[] = [];
  const look = pieceLook(env);
  const color = layerBackingColor(glyphs, env);
  for (const g of glyphs) {
    const seed = hashSeed(g.cutSeed, 'backing');
    if (mode === 'outline') {
      const polys = font.letterPolys?.(g, env) ?? [];
      const grow = OUTLINE_GROW * g.capPx;
      const u = unionMask(polys, grow + 3);
      if (!u) continue;
      const m = offsetMask(u.mask, grow);
      const p = pieceFromMask(`b${g.index}`, m, u.ox, u.oy, { kind: 'color', color }, look, { seed, marginMm: 0 });
      if (p) out.push(p);
    } else {
      const r = new Rng(hashSeed(g.seed, 'chip'));
      const ink = g.box.ink;
      const pad = 0.11;
      const x0 = ink.x0 - pad * r.range(0.8, 1.3);
      const x1 = ink.x1 + pad * r.range(0.8, 1.3);
      const y0 = ink.y0 - pad * r.range(0.8, 1.3);
      const y1 = ink.y1 + pad * r.range(0.8, 1.3);
      const j = () => r.range(-0.035, 0.035);
      let q: Vec2[] = [
        [x0 + j(), y0 + j()],
        [x1 + j(), y0 + j()],
        [x1 + j(), y1 + j()],
        [x0 + j(), y1 + j()],
      ];
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const a = r.range(-0.07, 0.07);
      q = q.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
      const ring: Ring = orientCW(q.map((p) => applyMat(g.mat, p)));
      const p = pieceFromRings(`b${g.index}`, [ring], { kind: 'color', color }, look, { seed, marginMm: 0 });
      if (p) out.push(p);
    }
  }
  return out;
}

/** Raises letter pieces by the backing paper thickness so they sit on their backing. */
export function raiseOverBacking(pieces: PieceSource[], env: LetterEnv): void {
  const th = paperThicknessMm(pieceLook(env));
  for (const p of pieces) p.elevationMm += th;
}
