/**
 * The candle behind the card, windows cut in the card, and pieces glued behind it. What the project keeps, and nothing about
 * drawing. A card without any of it has none of these keys.
 *
 *  - `project.candle`     the candle: on or off, and how bright. Presets and styles never touch it.
 *  - `ShapeLayer.window`  this shape is a hole: cut through the card and through every piece BELOW it in the list, with or
 *                         without a sheet of tissue paper behind it. Otherwise an ordinary piece (its cut follows the skill; it
 *                         moves, turns, scales and undoes like any other).
 *  - `LayerBase.behind`   glued behind the card: not there by day (except where a window shows it), a silhouette or a colour
 *                         when the candle is lit.
 */
import { getPaperType } from './papers';
import { throughLight } from './transmission';
import type { Layer, PaperTypeId, Project, RGB, ShapeLayer } from './types';

export interface Candle {
  v: 1;
  on: boolean;
  /** Candlelight, 0..1 (right end = more light). */
  light: number;
  /** Only on the throw-away copy made for a printer (export/choices.ts): never saved, never read. */
  print?: true;
}
export const CANDLE_LIGHT = 0.5;

export interface WindowCut {
  v: 1;
  /** Colour of the tissue paper glued behind the hole; null = an open hole. */
  tissue: RGB | null;
}
/** Warm yellow: what a lit window looks like, by day too. */
export const TISSUE_YELLOW: RGB = '#f3c34a';
export const TISSUES: readonly RGB[] = [TISSUE_YELLOW, '#e2574c', '#f08a4b', '#7fb069', '#5b9bd5', '#b48ad6', '#f4a6b8', '#fbf6e8'];
export const candleOf = (p: Pick<Project, 'candle'>): Candle => p.candle ?? { v: 1, on: false, light: CANDLE_LIGHT };
export const candleLit = (p: Pick<Project, 'candle'>): boolean => p.candle?.on === true;

export type WindowLayer = ShapeLayer & { window: WindowCut };
export const isWindow = (l: Layer): l is WindowLayer => l.kind === 'shape' && !!l.window;
/** Paper and lettering can be glued behind the card (tape, glue and craft things cannot). */
export const canBeBehind = (l: Layer): boolean => (l.kind === 'image' || l.kind === 'text' || l.kind === 'shape') && !isWindow(l);
export const isBehind = (l: Layer): boolean => l.behind === true && canBeBehind(l);

const lum = (hex: string): number => Math.max(...[1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2)));
/** How much of the flame comes through the card's own sheet, 0..1: its paper, thickness and colour (`as`: on another paper). */
export function cardThrough(p: Pick<Project, 'background'>, as?: PaperTypeId): number {
  const { paper, color, imageAssetId } = p.background;
  const type = getPaperType(as ?? paper.type);
  if (type.metallic) return 0;
  const { T, dyePower } = throughLight(type, as ? undefined : paper.thicknessMm);
  const c = imageAssetId ? paper.tint ?? type.baseColor : color;
  return T * Math.pow(Math.min(1, (HEX.test(c) ? lum(c) : 1) / 0.9), dyePower);
}

/** Not a piece on the card: a window is part of its sheet, and what is glued behind is a secret no film may give away. */
export const isOfTheCard = (l: Layer): boolean => isWindow(l) || isBehind(l);

/** The same card with the candle out: for a picture that is taken under a lamp (the films, the card in fifty years). */
export const candleOut = <P extends Pick<Project, 'candle'>>(p: P): P => (p.candle?.on ? { ...p, candle: { ...p.candle, on: false } } : p);

/** Does this card need the candle's drawing code at all? */
export const needsCandle = (p: Pick<Project, 'candle' | 'layers'>): boolean => candleLit(p) || p.layers.some((l) => isWindow(l) || isBehind(l));

/** Can this piece be clicked in the view that is open: the front of the card, or what is glued behind it? */
export const inView = (l: Layer, behindView: boolean): boolean => (behindView ? isBehind(l) || isWindow(l) : !isBehind(l));

const HEX = /^#[0-9a-f]{6}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** From a file, never trusted. */
export function normalizeCandle(v: unknown): Candle | undefined {
  if (!isObj(v) || v.v !== 1) return undefined;
  const light = typeof v.light === 'number' && Number.isFinite(v.light) ? Math.min(1, Math.max(0, v.light)) : CANDLE_LIGHT;
  return { v: 1, on: v.on === true, light };
}
export function normalizeWindow(v: unknown): WindowCut | undefined {
  if (!isObj(v) || v.v !== 1) return undefined;
  return { v: 1, tissue: typeof v.tissue === 'string' && HEX.test(v.tissue) ? v.tissue : null };
}
/** The two marks on a layer that was read from a file. */
export function sanitizeCandleFields(l: Layer): void {
  if (l.kind === 'shape' && l.window !== undefined) {
    const w = normalizeWindow(l.window);
    if (w) l.window = w;
    else delete l.window;
  }
  if (l.behind !== undefined && !isBehind(l)) delete l.behind;
}
