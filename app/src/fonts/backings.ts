/**
 * Generic letter backings: 'outline' (a contrasting offset layer cut around each letter) and
 * 'chip' (each letter mounted on a small hand-cut card rectangle).
 */
import type { PieceSource, Ring } from '../build/types';
import type { Project, RGB, TextLayer, Vec2 } from '../model/types';
import { hashSeed, Rng } from '../util/random';
import { type LetterEnv, type PlacedGlyph, contrastRatio, paperThicknessMm, pieceFromMask, pieceFromRings, pieceLook, unionMask } from './common';
import { applyMat, offsetMask, orientCW } from './geom';
import { resolveLetterColors, type FontImpl } from './layout';

/** Outline width as a fraction of the cap height. */
export const OUTLINE_GROW = 0.1;

/** The papers an automatic backing is cut from: cream, dark green card, kraft (the first wins a tie). */
const BACKING_PAPERS: RGB[] = ['#fbf8f1', '#23331f', '#b78a58'];

/** Contrast ratio from which more contrast adds nothing (the WCAG level for text). */
const ENOUGH_CONTRAST = 4.5;

/**
 * The automatic backing paper: the one that stands out most from BOTH the letters (their average) and the card they
 * sit on, by contrast ratio (each counted up to ENOUGH_CONTRAST, the two multiplied: a paper that is good for one
 * and poor for the other loses). A chip or outline in the colour of the card is invisible (cream on a cream card),
 * so on a light card this gives dark green or kraft; light letters on a dark card get kraft. With no card colour only
 * the letters count; with no letters, only the card; with neither, cream.
 */
export function pickBackingColor(letters: RGB[], card: RGB | null): RGB {
  let best = BACKING_PAPERS[0];
  let bestScore = -1;
  for (const paper of BACKING_PAPERS) {
    const onLetters = letters.length ? letters.reduce((sum, c) => sum + contrastRatio(paper, c), 0) / letters.length : ENOUGH_CONTRAST;
    const onCard = card ? contrastRatio(paper, card) : ENOUGH_CONTRAST;
    const score = Math.min(onLetters, ENOUGH_CONTRAST) * Math.min(onCard, ENOUGH_CONTRAST);
    if (score > bestScore + 1e-9) {
      best = paper;
      bestScore = score;
    }
  }
  return best;
}

/**
 * The backing colour a text layer gets while `layer.backingColor` is empty ("auto"), as the colour swatch of the
 * panel shows it. Uses the letter colours as they are on the card and the project's card colour.
 */
export function autoBackingFor(layer: TextLayer, project: Project): RGB {
  const letters = resolveLetterColors(layer).filter((c): c is RGB => !!c);
  return pickBackingColor(letters, project.background?.color ?? null);
}

/**
 * One backing paper for the whole layer (a crafter cuts all backings from the same sheet): the colour the user
 * picked, else the automatic one (pickBackingColor) for these letters on this card.
 */
export function layerBackingColor(glyphs: PlacedGlyph[], env: LetterEnv): string {
  if (env.layer.backingColor) return env.layer.backingColor;
  return pickBackingColor(
    glyphs.map((g) => g.color),
    env.ctx?.project?.background?.color ?? null,
  );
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
