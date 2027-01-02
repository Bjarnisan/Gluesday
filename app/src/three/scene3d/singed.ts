/**
 * The char and brown along an edge that was burnt, painted into a sheet's own picture for 3D paper. The same map as a photo (raytrace/shape/charred.ts
 * edgeMarks and charredFilm) and as Standard's shader, with the same noise at the same places: The same ramp as every burn in the program (burn/look.ts), with its ash and cracks (burn/crust.ts). Only for things
 * made since Project.burnedAs: what was burnt before is not painted at all.
 */
import { applyCrust, browned, chromaOf, crustAt, type Crust } from '../../burn/crust';
import { blackMm, CHAR_RGB, EDGE_BLACK as BLACK, EDGE_BROWN as BROWN, EDGE_BROWN_RGB as BROWN_RGB, EDGE_BROWNED as BROWNED, EDGE_RAGGED as RAGGED, rimScorch, scorchTint } from '../../burn/look';
import { ragAt } from '../../burn/rag';
import type { Ring } from '../../geometry/polygon';
import { edgeFire } from './edgeFire';
import { fbmAt } from '../../geometry/noise';
import { finish } from '../../util/steps';

/** Scorch reaches so far in from the edge, mm, from here to there, and is so brown at the char (as the photo has it). */
const FROM_MM = 2, TO_MM = 7, SCORCH = 0.8;

const lin = (v: number): number => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const srgb = (v: number): number => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const CHAR = CHAR_RGB.map((v) => lin(255 * v)), BROWNS = BROWN_RGB.map((v) => lin(255 * v));

/** lin() of every byte: a picture has no others, and a power is slow. */
const LIN = Float64Array.from({ length: 256 }, (_, v) => lin(v)), shift1 = fbmAt(23, 0.45, 3), shift2 = fbmAt(29, 2.2, 2), mix = new Float64Array(3);

/** The black and the dark brown along the very edge, over what the scorch made of the paper (`px`), as the photo lays them. `own`: the paper, through lin(). */
function charred(px: Uint8ClampedArray, own: Float64Array, x: number, y: number, d: number): void {
  if (d > BROWN[1] + 1.5 * RAGGED) return;
  const e = d - RAGGED * Math.max(0, shift1(x, y) + 0.5 * shift2(x, y));
  const black = 1 - smooth(BLACK[0], BLACK[1], e), brown = BROWNED * (1 - smooth(BROWN[0], BROWN[1], e));
  if (brown <= 0) return;
  // (how much of the paper the marks cover already, and then)
  const a0 = Math.max(0, 1 - Math.min(LIN[px[0]] / Math.max(1e-4, own[0]), LIN[px[1]] / Math.max(1e-4, own[1]), LIN[px[2]] / Math.max(1e-4, own[2]))), a1 = black + (1 - black) * (brown + (1 - brown) * a0);
  for (let c = 0; c < 3; c++) {
    const had = LIN[px[c]] - (1 - a0) * own[c], laid = CHAR[c] * black + (1 - black) * (BROWNS[c] * brown + (1 - brown) * had);
    mix[c] = Math.min(laid, Math.max(0, had + a1 - a0));
  }
  // (nothing burnt is green or blue)
  for (let c = 1; c < 3; c++) mix[c] -= brown * Math.max(0, mix[c] - 0.75 * mix[c - 1]);
  for (let c = 0; c < 3; c++) px[c] = srgb(Math.min(1, Math.max(a1 >= 0.9 ? CHAR[c] * a1 : 0, mix[c]) + (1 - a1) * own[c]));
}

/** A burnt piece as plain numbers, for a worker too (burn/work.ts). `on`: how it lies on the sheet: a b c d e f of a turn and a shift, and the size of a texel, mm. */
export interface ToSinge {
  data: Uint8ClampedArray;
  w: number;
  h: number;
  /** 1 where there is paper. */
  inside: Uint8Array;
  /** Its outline on the sheet, mm, y up. */
  rings: Ring[];
  on: readonly number[];
}
/** The picture of a piece that was cut out with a flame, browned along its rim; `data` is written in. */
export function* singePieceSteps({ data, w, h, inside, rings, on: [a, b, c, d, e, f, sx, sy] }: ToSinge): Generator<void, Uint8ClampedArray> {
  // (where a texel lies on the sheet, mm, y down)
  const at = (i: number, j: number): [number, number] => {
    const u = (i + 0.5) * sx, v = -(j + 0.5) * sy;
    return [a * u + c * v + e, -(b * u + d * v + f)];
  };
  const edge = edgeFire(rings);
  // (outside the piece nothing is seen; inside, the distance comes from the outline: the fields hold it only a few texels deep)
  yield* singeSteps(data, w, h, (i, j) => {
    if (!inside[j * w + i]) return 0;
    const [x, y] = at(i, j);
    return edge(x, -y);
  }, at);
  return data;
}

/**
 * Browns `data` (RGBA, w x h) in place. `inMm`: how far a texel lies inside the paper's edge (mm); `at`: where it lies on the sheet (mm).
 * `paper` (sRGB 0..255): the picture is not the paper's colour but what that is multiplied by (the card).
 */
export const singe = (...a: Parameters<typeof singeSteps>): void => finish(singeSteps(...a));
/** The same, some rows in each step: a large piece takes a third of a second. */
export function* singeSteps(data: Uint8Array | Uint8ClampedArray, w: number, h: number, inMm: (i: number, j: number) => number, at: (i: number, j: number) => [number, number], paper?: readonly [number, number, number]): Generator<void, void> {
  const tint: [number, number, number] = [1, 1, 1], rag = [0, 0, 0, 0], own = [0, 0, 0], px = new Uint8ClampedArray(3);
  const crust: Crust = { ash: 0, crack: 0, flake: 0 };
  const noise = (seed: number, mm: number): ((x: number, y: number) => number) => { const at = fbmAt(seed, mm, 2); return (x, y) => Math.min(1, Math.max(0, 0.5 + 0.65 * at(x, y))); };
  const far = noise(17, 6.5), nearer = noise(19, 1.4), grain = noise(7, 1.6), tooth = noise(101, 0.35), cloud = noise(102, 1.6), sheen = noise(103, 1.1), ownLin = new Float64Array(3);
  for (let j = 0; j < h; j++) {
    if (j % 12 === 11) yield;
    for (let i = 0; i < w; i++) {
      const o = 4 * (j * w + i), d = Math.max(0, inMm(i, j));
      if (d > TO_MM) continue;
      const [x, y] = at(i, j), wide = FROM_MM + (TO_MM - FROM_MM) * (0.7 * far(x, y) + 0.3 * nearer(x, y));
      ragAt(x, y, rag);
      const fine = grain(x, y), sc = rimScorch(SCORCH * Math.max(0, 1 - d / wide), d, rag[2], fine);
      scorchTint(sc, tint);
      for (let c = 0; c < 3; c++) own[c] = paper ? (paper[c] * data[o + c]) / 255 : data[o + c], ownLin[c] = paper ? lin(own[c]) : LIN[data[o + c]];
      const chroma = chromaOf(own[0], own[1], own[2]);
      for (let c = 0; c < 3; c++) px[c] = browned(own[c] * tint[c], own[c], c, sc, chroma);
      charred(px, ownLin, x, y, d);
      // char is not one flat tone: brown black as in a photo, its shade comes and goes, the tooth shows and here and there it shines dully
      const dark = 1 - smooth(45, 85, 0.3 * px[0] + 0.6 * px[1] + 0.1 * px[2]);
      if (dark > 0) {
        const shade = 0.82 * (1 + 0.6 * (tooth(x, y) - 0.5) + 0.45 * (cloud(x, y) - 0.5)), shine = 14 * smooth(0.6, 0.85, sheen(x, y));
        for (let c = 0; c < 3; c++) px[c] += (px[c] * shade * [1.03, 1, 0.95][c] + shine - px[c]) * dark;
      }
      applyCrust(px, 0, crustAt(x, y, d, blackMm(rag[2], fine), crust), chroma);
      for (let c = 0; c < 3; c++) data[o + c] = paper ? (px[c] * 255) / Math.max(1, paper[c]) : px[c];
    }
  }
}
