/**
 * What one sees through and that sticks out over the card's edge, on paper: tape, clear stickers, faded pieces. In the picture there is
 * less than a whole dot there. Of clear film so little that the line to cut along went under it; of the others the card's colour, which
 * runs on past the card, showed through as a patch. So the picture is told where such things lie (outline.ts filmOnWhite). Pure.
 */
import { straightEdge } from '../crumple/record';
import { layerMatrix } from '../engine/Engine';
import type { Ring } from '../geometry/polygon';
import { tapeOutline, tapePose } from '../glue/tapePose';
import { pieceBox, sticksOut } from '../model/cardShapes';
import { groupIndex } from '../model/groups';
import type { Layer, Project, TapeLayer, Vec2 } from '../model/types';
import { layoutOf } from '../render/capture/caps';
import { mat3Apply, mat3Mul, mat3Scale } from '../render/glkit';

/** So much of what is behind it (0..1) each tape hides beside the card. Not here: all of it. */
const TAPE_HIDES: Partial<Record<TapeLayer['tape'], number>> = { clear: 0.15, washi: 0.53, masking: 0.75 };
/** The film of a clear sticker. */
const FILM_HIDES = 0.15;

const isClear = (l: Layer): boolean => (l.kind === 'tape' ? l.tape === 'clear' : 'sticker' in l && l.sticker?.backing === 'clear');
const hides = (l: Layer): number => (l.kind === 'tape' ? (TAPE_HIDES[l.tape] ?? 1) : isClear(l) ? FILM_HIDES : 1) * (l.opacity ?? 1);

/** The sides of a strip wander this far (mm) past its straight outline, its ends, toothed or torn by a small hand, further; a piece has a margin of paper. */
const SIDES_MM = 1, ENDS_MM = 4, MARGIN_MM = 4;

export interface Film {
  /** Where it can be, px of the picture. */
  ring: Ring;
  /** The least alpha (0..255) that belongs to it and is not the soft rim of something. */
  least: number;
  /** Its alpha where nothing but it is, beside the card. */
  full: number;
  /** It has no colour of its own: what the picture has there is a tint of the card's. */
  clear: boolean;
}

/** What one sees through and sticks out of this card, for its picture at `scale`. */
export function filmsOut(p: Project, scale: number): Film[] {
  const shown = groupIndex(p), through = p.layers.filter((l) => !l.behind && shown.visible(l) && sticksOut(p, l) && hides(l) < 0.99 && hides(l) > 0.01);
  if (!through.length) return [];
  const [x0, y0] = layoutOf(p).frameRect, mm = p.canvas.dpi / 25.4;
  return through.map((l) => {
    const line = l.kind === 'tape' ? stripOn(l, mm) : pieceBox(l, mm, MARGIN_MM * mm);
    return { ring: line.map(([x, y]): Vec2 => [(x - x0) * scale, (y - y0) * scale]), least: 255 * 0.5 * hides(l), full: 255 * hides(l), clear: isClear(l) };
  });
}

/**
 * The same card on plain white paper, when something of a colour of its own sticks out that one sees through (outline.ts filmOnWhite); else null:
 * clear film has no colour to be told. Flat and with its edges as on paper (shot.ts forPrinter), but not made lighter as a white card's own print is:
 * the part beside the card is under the same light as the part on it.
 */
export function onWhitePaper(p: Project, films: readonly Film[]): Project | null {
  const { paper } = p.background;
  return films.some((f) => !f.clear) ? { ...straightEdge(p), finish: { ...p.finish, pressed: true }, background: { ...p.background, color: '#ffffff', imageAssetId: null, paper: { ...paper, type: 'cardstock', tint: null, printMode: 'none' } } } : null;
}

/** The strip as the hand laid it, card px. */
function stripOn(l: TapeLayer, mm: number): Vec2[] {
  const m = mat3Mul(layerMatrix(l, null), mat3Scale(mm, mm));
  return tapeOutline(tapePose(l), l.lengthMm + 2 * ENDS_MM, l.widthMm + 2 * SIDES_MM).map(([u, v]) => mat3Apply(m, u, v));
}
