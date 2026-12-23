/**
 * The torn edge of the card itself: one outline and one second line (where the printed skin ends) for the whole card, made by the
 * tear of the pieces (cutPiece -> torn.ts), so it follows the kind of paper, its grain and the maker's skill like theirs. Made once
 * per card. This is the tear of a rectangle; who wants to know where the card ends asks cut/cardOutline.ts. Same card, same tear.
 *
 * Coordinates: card px, (0, 0) = the upper left corner of the card.
 */
import type { CutResult, PieceSource } from '../build/types';
import { bounds, type Ring } from '../geometry/polygon';
import { leafOf } from '../model/cardShapes';
import { styleDefaultOf } from '../model/pieceDefaults';
import type { PaperParams, PieceLook, Project } from '../model/types';
import { hashSeed } from '../util/random';
import { cutPiece } from './index';

export type CardSide = 'left' | 'right' | 'top' | 'bottom';

export interface CardTear {
  /** Changes whenever the lines do. */
  key: string;
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  /** The outline and, ring for ring, the end of the printed skin inside it. */
  rings: Ring[];
  front: Ring[];
  /** Where the back skin is the missing one: discs x, y, radius (px), as CutResult.thin. */
  thin: number[];
  /** Seen from the other side of the paper: where the printed skin is the missing one there, the skin on this side is whole, and the other way round. */
  behind?: true;
  /** How far (mm) the outline lies inside the card's rectangle at most. */
  inMm: number;
}

export interface CardTearSpec {
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  paper: PaperParams;
  /** Ladder skill of the person who tore it. */
  skill: number;
  seed: number;
  /** Sides that are not torn (the fold of a card that opens). */
  whole?: readonly CardSide[];
}

/** The outline comes this close to the card's rectangle on every torn side: the canvas is the size of the finished card. */
const REST_MM = 0.1;
/** A side that is not torn runs this far beyond the card while the rest is torn, and is then cut off at the card's line. */
const BEYOND_MM = 25;

export function tearCard(o: CardTearSpec): CardTear {
  const { widthPx: W, heightPx: H, pxPerMm: mm } = o;
  const whole = (s: CardSide) => o.whole?.includes(s) ?? false;
  const B = BEYOND_MM * mm;
  const x0 = whole('left') ? -B : 0, x1 = whole('right') ? W + B : W, y0 = whole('top') ? -B : 0, y1 = whole('bottom') ? H + B : H;
  const look: PieceLook = {
    cut: { tool: 'torn', skill: o.skill, marginMm: 0, marginFill: 'source', fillHoles: true, roughness: 0.2, seed: o.seed },
    paper: o.paper,
    glue: { type: 'none', amount: 0, mess: 0, lift: 0 },
  } as PieceLook;
  const src: PieceSource = {
    key: 'card', mask: { width: 0, height: 0, data: new Uint8Array(0) }, originX: 0, originY: 0, fill: { kind: 'color', color: '#ffffff' },
    outline: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]], look, elevationMm: 0, seed: o.seed,
    // (the machine direction of a card runs along its long side, as the renderer shades it)
    grainAngle: W >= H ? 0 : Math.PI / 2,
  };
  const cut: CutResult = cutPiece(src, mm);
  // the hand tears in and out of the line; the finished card reaches exactly to its rectangle: a stretch of a percent or so
  const b = bounds(cut.rings), r = REST_MM * mm;
  const fit = (lo: number, hi: number, to: number, a: boolean, c: boolean) => {
    const from = a ? lo : r, k = ((c ? hi : to - r) - from) / (hi - lo);
    return (v: number) => from + (v - lo) * k;
  };
  const fx = fit(b.minX, b.maxX, W, whole('left'), whole('right')), fy = fit(b.minY, b.maxY, H, whole('top'), whole('bottom'));
  const clampX = (v: number) => (whole('left') && v < 0 ? 0 : whole('right') && v > W ? W : v);
  const clampY = (v: number) => (whole('top') && v < 0 ? 0 : whole('bottom') && v > H ? H : v);
  const place = (ring: Ring): Ring => ring.map(([x, y]) => [clampX(fx(x)), clampY(fy(y))]);
  const rings = cut.rings.map(place), front = (cut.front ?? []).map(place), from = cut.thin ?? [];
  const thin: number[] = [];
  for (let i = 0; i + 2 < from.length; i += 3) {
    const x = fx(from[i]), y = fy(from[i + 1]), q = from[i + 2];
    if (x > -q && y > -q && x < W + q && y < H + q) thin.push(x, y, q);
  }
  let deep = 0;
  for (const ring of rings) for (const [x, y] of ring) deep = Math.max(deep, Math.min(x, W - x, y, H - y));
  return { key: keyOf(o), widthPx: W, heightPx: H, pxPerMm: mm, rings, front, thin, inMm: deep / mm };
}

const keyOf = (o: CardTearSpec): string =>
  [o.widthPx, o.heightPx, o.pxPerMm.toFixed(4), o.paper.type, o.paper.printMode, o.skill, o.seed, (o.whole ?? []).join('')].join('|');

type TornCard = Pick<Project, 'id' | 'styleId' | 'pieceDefaults' | 'canvas' | 'background' | 'opening'>;

/** Ladder skill of who made the card. */
export const makerSkill = (p: Pick<Project, 'styleId' | 'pieceDefaults'>): number => p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill');

/**
 * What the tear of this card is made from; null = its edge is not torn. A card that opens is torn while it is shut: both its leaves have the
 * same edge, and its fold (at the left of the front, or at its top) stays whole. As seen from the front; cardOutline.ts turns it over.
 */
export function cardTearSpec(p: TornCard): CardTearSpec | null {
  const { background: bg, canvas } = p;
  if (bg.edge !== 'torn') return null;
  // (a card without a picture is a sheet of its own colour, whatever that paper is usually printed with: as the renderer draws it)
  const printMode = !bg.imageAssetId ? 'none' : bg.paper.printMode === 'none' ? 'photo' : bg.paper.printMode;
  const leaf = leafOf(p);
  return {
    widthPx: canvas.widthPx, heightPx: canvas.heightPx, pxPerMm: canvas.dpi / 25.4,
    paper: { ...bg.paper, printMode }, skill: makerSkill(p), seed: hashSeed(p.id, 'card-tear'),
    ...(leaf ? { whole: [leaf.fold === 'top' ? 'top' : 'left'] as const } : {}),
  };
}

/** What tells the tear of this card from another, without making it; null = its edge is not torn. */
export function cardTearKey(p: TornCard): string | null {
  const spec = cardTearSpec(p);
  return spec && keyOf(spec);
}

let last: CardTear | null = null;
/** The torn edge of this card (the last one is kept: views that take turns ask for the same); null = its edge is not torn. */
export function cardTear(p: TornCard): CardTear | null {
  const spec = cardTearSpec(p);
  if (!spec) return null;
  return last?.key === keyOf(spec) ? last : (last = tearCard(spec));
}
