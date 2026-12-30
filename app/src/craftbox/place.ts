/** Craft box: what a click or a drawn line with the tool puts on the card. Pure (DOM-free). */
import type { CraftKind, CraftLayer, StitchKind, Vec2 } from '../model/types';
import { randomSeed } from '../util/random';
import { breakCard, movedMend, PIECES } from './goldBreak';
import { createCraftLayer } from './model';

export interface CraftPick {
  craft: CraftKind;
  sizeMm: number;
  color: string;
  yarn: 'cord' | 'wool' | 'pipe' | 'tinsel';
  pom?: 'tinsel' | 'fluffy';
  /** The card cuts off what reaches over its edge (Background.overEdge): no scissors go through a pom-pom, so that one sticks out all the same. */
  trims?: boolean;
  stitch?: StitchKind;
  /** Gold mend: the card being torn (canvas px, and px per mm). */
  card?: { w: number; h: number; pxPerMm: number };
  /** Gold mend: in how many parts it breaks. */
  pieces?: number;
  /** Needle and thread: the word to sew where it is clicked (empty: a line is drawn). */
  word?: string;
}

/** Does this thing follow a drawn line? (Buttons and eyes are clicked on.) */
export const isDrawn = (craft: CraftKind): boolean => craft === 'yarn' || craft === 'cotton' || craft === 'thread' || craft === 'pins' || craft === 'gold';

/** The card broken (where it was clicked, or along the drawn line) and mended: the cracks are kept in the card from now on. */
function mended({ sizeMm, color, card, pieces }: CraftPick, points: readonly Vec2[], drawn: boolean): CraftLayer {
  const { w, h, pxPerMm } = card!, seed = randomSeed();
  const mend = breakCard(drawn ? points : [points[0]], w, h, pxPerMm, seed, pieces ?? PIECES.start), all = mend.cracks.flatMap((c) => c.line);
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x = Math.round((Math.min(...xs) + Math.max(...xs)) / 2), y = Math.round((Math.min(...ys) + Math.max(...ys)) / 2);
  const here = movedMend(mend, -x, -y);
  return { ...createCraftLayer('gold', x, y, { sizeMm, color, seed, path: here.cracks[0].line, mend: here }), locked: true };
}

/** A mended card broken in more or fewer parts: the same blow, the same main crack. */
export function inPieces(l: CraftLayer, pieces: number, card: NonNullable<CraftPick['card']>): void {
  if (!l.mend || pieces === l.mend.pieces) return;
  const { x, y } = l.transform, from = l.mend.from.map((p): Vec2 => [p[0] + x, p[1] + y]);
  l.mend = movedMend(breakCard(from, card.w, card.h, card.pxPerMm, l.seed >>> 0, pieces), -x, -y);
  l.path = l.mend.cracks[0].line;
}

/**
 * The layer for points in canvas px; `minLen` is the shortest line that counts as drawn (canvas px). A shorter one is a
 * dab: a tuft of cotton wool, and nothing at all for yarn (null).
 */
export function placeCraft(pick: CraftPick, points: readonly Vec2[], minLen: number): CraftLayer | null {
  const { craft, sizeMm, color, yarn } = pick;
  // (pin holes are not one thing laid down: ui/viewport/pinTool.ts)
  if (craft === 'pins') return null;
  let len = 0;
  for (let i = 1; i < points.length; i++) len += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  const stitch = pick.stitch;
  const word = craft === 'thread' ? pick.word?.trim() : undefined;
  if (craft === 'gold') return pick.card ? mended(pick, points, len >= minLen) : null;
  if (word) return createCraftLayer(craft, points[0][0], points[0][1], { sizeMm, color, stitch, word, name: `Sewn "${word}"` });
  if (!isDrawn(craft) || len < minLen) return craft === 'yarn' || craft === 'thread' ? null : createCraftLayer(craft, points[0][0], points[0][1], { sizeMm, color, pom: pick.pom, ...(craft === 'pompom' && pick.trims ? { overEdge: 'out' as const } : {}) });
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (Math.min(...ys) + Math.max(...ys)) / 2;
  return createCraftLayer(craft, x, y, { sizeMm, color, yarn, stitch, ...(craft === 'thread' ? { name: 'Sewn line' } : {}), path: points.map((p) => [p[0] - x, p[1] - y] as Vec2) });
}
