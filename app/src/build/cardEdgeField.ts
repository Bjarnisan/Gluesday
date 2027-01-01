/**
 * The two lines of a torn card (cut/cardTear.ts) as distances for the graphics card, in the form of a torn piece's fields texture
 * (types.ts BuiltPiece.fields: R outline, G end of the printed skin, B back skin missing). A whole card would be 35 MB and most of
 * it says "far from any edge", so only a strip along each side is kept, the four below each other: top, bottom, left, right (the
 * last two turned: their long way runs along the texture's rows). Each strip runs past the corners, so any of them can answer there.
 * A card with a shape has an edge anywhere, so there the whole card is one picture (`whole`), with larger texels where that is too much.
 * Reader: render/shaders/cardTear.ts.
 */
import type { CardTear } from '../cut/cardTear';
import type { Ring } from '../geometry/polygon';
import { finish } from '../util/steps';
import { signedDistanceSteps, stampThin, stampTornLineSteps, TORN_LINE_BIAS } from './rasterize';

/** A strip reaches this far outside the card's rectangle, and this far further in than the outline does (mm): room for the widest strip. */
const EDGE_OUT_MM = 4;
const EDGE_IN_MM = 7;
/** No texture side longer than this: a bigger card gets coarser texels. */
const MAX_SIDE = 8192;

export interface CardEdgeField {
  width: number;
  height: number;
  /** RGBA per texel, distances in card px. */
  data: Float32Array;
  /** Card px per texel. */
  cell: number;
  /** Card px of a strip's first row and column outside the card. */
  outPx: number;
  /** How far (mm) a strip reaches into the card. */
  inMm: number;
  /** One picture of the whole card, not four strips. */
  whole?: true;
  /** 1: only the outline, for an edge that is not torn. */
  channels: 1 | 4;
}

/** G from texels to card px. It stays at or below -1, "far from the line": above that the shader takes the card for a flap that shows its back. */
const secondLine = (g: number, cell: number): number => Math.min(-1, (g + TORN_LINE_BIAS) * cell - TORN_LINE_BIAS);

/** Texels of a picture of the whole card at most: 32 MB with its small copies. */
const WHOLE_MAX = 3.2e6;

function* wholeField(t: CardTear, most = WHOLE_MAX): Generator<void, CardEdgeField> {
  const mm = t.pxPerMm, W = t.widthPx + 2 * EDGE_OUT_MM * mm, H = t.heightPx + 2 * EDGE_OUT_MM * mm;
  const cell = Math.max(1, Math.sqrt((W * H) / most), Math.max(W, H) / MAX_SIDE), out = Math.ceil((EDGE_OUT_MM * mm) / cell);
  const width = Math.ceil(t.widthPx / cell) + 2 * out, height = Math.ceil(t.heightPx / cell) + 2 * out, channels = t.front.length ? 4 : 1;
  const scaled = (rs: readonly Ring[]): Ring[] => (cell === 1 ? (rs as Ring[]) : rs.map((r) => r.map(([x, y]) => [x / cell, y / cell])));
  const data = new Float32Array(width * height * channels), clamp = Math.ceil(Math.max(t.widthPx, t.heightPx) / cell);
  yield* signedDistanceSteps(scaled(t.rings), width, height, -out, -out, clamp, data, channels);
  if (channels === 4) {
    yield* stampTornLineSteps(scaled(t.front), data, width, height, -out, -out, clamp);
    stampThin(cell === 1 ? t.thin : t.thin.map((v) => v / cell), data, width, height, -out, -out);
  }
  if (cell !== 1)
    for (let i = 0; i < data.length; i += channels) {
      data[i] *= cell;
      if (channels === 4) data[i + 1] = secondLine(data[i + 1], cell);
    }
  return { width, height, data, cell, outPx: out * cell, inMm: t.inMm, whole: true, channels };
}

/** The same tear from the other side: the skin is missing there where it is whole here. (Only near the tear: elsewhere both are whole.) */
function fromBehind(f: CardEdgeField, pxPerMm: number): CardEdgeField {
  const d = f.data;
  if (f.channels === 4) for (let i = 0; i < d.length; i += 4) {
    if (d[i + 1] > -1.5) continue;
    // (no band, as at the fold: nothing is missing on either side)
    const gap = (Math.max(0, d[i]) - d[i + 1] - TORN_LINE_BIAS) / pxPerMm;
    d[i + 2] = (-1 - d[i + 2]) * Math.min(1, Math.max(0, (gap - 0.05) / 0.2));
  }
  return f;
}

const given = new WeakMap<object, CardEdgeField>();
/** The picture of this outline was made elsewhere (cardEdgeSoon.ts): whoever asks for it from now on gets that one. */
export const giveEdgeField = (t: CardTear, f: CardEdgeField): void => void given.set(t, f);
export const edgeFieldGiven = (t: CardTear): boolean => given.has(t);

/** `most`: no more texels than this for a card with a shape (for a soft shadow a few are enough). */
export const cardEdgeField = (...a: Parameters<typeof cardEdgeFieldSteps>): CardEdgeField => finish(cardEdgeFieldSteps(...a));
/** cardEdgeField() in small parts: a whole card takes some tenths of a second. */
export function* cardEdgeFieldSteps(t: CardTear & { shaped?: boolean }, most?: number): Generator<void, CardEdgeField> {
  const there = most === undefined ? given.get(t) : undefined;
  if (there) return there;
  const f = yield* t.shaped ? wholeField(t, most) : stripField(t);
  yield;
  return t.behind ? fromBehind(f, t.pxPerMm) : f;
}

function* stripField(t: CardTear): Generator<void, CardEdgeField> {
  const mm = t.pxPerMm, cell = Math.max(1, (Math.max(t.widthPx, t.heightPx) + 2 * EDGE_OUT_MM * mm) / MAX_SIDE);
  const out = Math.ceil((EDGE_OUT_MM * mm) / cell), inMm = t.inMm + EDGE_IN_MM, T = out + Math.ceil((inMm * mm) / cell);
  const w = Math.ceil(t.widthPx / cell), h = Math.ceil(t.heightPx / cell), width = Math.max(w, h) + 2 * out;
  const scaled = (rs: readonly Ring[]): Ring[] => (cell === 1 ? (rs as Ring[]) : rs.map((r) => r.map(([x, y]) => [x / cell, y / cell])));
  const rings = scaled(t.rings), front = scaled(t.front), thin = cell === 1 ? t.thin : t.thin.map((v) => v / cell);
  const data = new Float32Array(width * 4 * T * 4), clamp = Math.ceil((inMm * mm) / cell);
  // (beyond the end of the shorter sides nothing is ever read)
  const strip = function* (k: number, x0: number, y0: number, nx: number, ny: number, turned: boolean, flip: boolean): Generator<void, void> {
    yield;
    const f = new Float32Array(nx * ny * 4);
    yield* signedDistanceSteps(rings, nx, ny, x0, y0, clamp, f, 4);
    yield* stampTornLineSteps(front, f, nx, ny, x0, y0, clamp);
    stampThin(thin, f, nx, ny, x0, y0);
    for (let across = 0; across < T; across++)
      for (let along = 0; along < (turned ? ny : nx); along++) {
        const a = flip ? T - 1 - across : across, i = 4 * (turned ? along * nx + a : a * nx + along), o = 4 * ((k * T + across) * width + along);
        data[o] = f[i] * cell;
        data[o + 1] = secondLine(f[i + 1], cell);
        data[o + 2] = f[i + 2];
      }
  };
  // (whole px of the card's far sides, so a strip's last row lies as far out as its first one: the reader measures from w * cell)
  yield* strip(0, -out, -out, w + 2 * out, T, false, false);
  yield* strip(1, -out, h + out - T, w + 2 * out, T, false, true);
  yield* strip(2, -out, -out, T, h + 2 * out, true, false);
  yield* strip(3, w + out - T, -out, T, h + 2 * out, true, true);
  return { width, height: 4 * T, data, cell, outPx: out * cell, inMm, channels: 4 };
}
