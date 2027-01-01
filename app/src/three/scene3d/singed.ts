/**
 * The char and brown along an edge that was burnt, painted into a sheet's own picture for 3D paper. The same map as a photo (raytrace/shape/charred.ts
 * edgeMarks and charredFilm) and as Standard's shader, with the same noise at the same places: The same ramp as every burn in the program (burn/look.ts), with its ash and cracks (burn/crust.ts). Only for things
 * made since Project.burnedAs: what was burnt before is not painted at all.
 */
import { applyCrust, browned, chromaOf, crustAt, type Crust } from '../../burn/crust';
import { blackMm, CHAR_RGB, EDGE_BLACK as BLACK, EDGE_BROWN as BROWN, EDGE_BROWN_RGB as BROWN_RGB, EDGE_BROWNED as BROWNED, EDGE_RAGGED as RAGGED, rimScorch, scorchTint } from '../../burn/look';
import { ragAt } from '../../burn/rag';
import { fbm2D } from '../../geometry/noise';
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

/** The black and the dark brown along the very edge, over what the scorch made of the paper (`px`), as the photo lays them. */
function charred(px: Uint8ClampedArray, own: readonly number[], x: number, y: number, d: number): void {
  if (d > BROWN[1] + 1.5 * RAGGED) return;
  const e = d - RAGGED * Math.max(0, fbm2D(x, y, 23, 0.45, 3) + 0.5 * fbm2D(x, y, 29, 2.2, 2));
  const black = 1 - smooth(BLACK[0], BLACK[1], e), brown = BROWNED * (1 - smooth(BROWN[0], BROWN[1], e));
  if (brown <= 0) return;
  // (how much of the paper the marks cover already, and then)
  const a0 = Math.max(0, 1 - Math.min(...own.map((v, c) => lin(px[c]) / Math.max(1e-4, lin(v))))), a1 = black + (1 - black) * (brown + (1 - brown) * a0);
  const mix = [0, 1, 2].map((c) => {
    const had = lin(px[c]) - (1 - a0) * lin(own[c]), laid = CHAR[c] * black + (1 - black) * (BROWNS[c] * brown + (1 - brown) * had);
    return Math.min(laid, Math.max(0, had + a1 - a0));
  });
  // (nothing burnt is green or blue)
  for (let c = 1; c < 3; c++) mix[c] -= brown * Math.max(0, mix[c] - 0.75 * mix[c - 1]);
  for (let c = 0; c < 3; c++) px[c] = srgb(Math.min(1, Math.max(a1 >= 0.9 ? CHAR[c] * a1 : 0, mix[c]) + (1 - a1) * lin(own[c])));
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
  const noise = (x: number, y: number, seed: number, mm: number): number => Math.min(1, Math.max(0, 0.5 + 0.65 * fbm2D(x, y, seed, mm, 2)));
  for (let j = 0; j < h; j++) {
    if (j % 12 === 11) yield;
    for (let i = 0; i < w; i++) {
      const o = 4 * (j * w + i), d = Math.max(0, inMm(i, j));
      if (d > TO_MM) continue;
      const [x, y] = at(i, j), wide = FROM_MM + (TO_MM - FROM_MM) * (0.7 * noise(x, y, 17, 6.5) + 0.3 * noise(x, y, 19, 1.4));
      ragAt(x, y, rag);
      const fine = noise(x, y, 7, 1.6), sc = rimScorch(SCORCH * Math.max(0, 1 - d / wide), d, rag[2], fine);
      scorchTint(sc, tint);
      for (let c = 0; c < 3; c++) own[c] = paper ? (paper[c] * data[o + c]) / 255 : data[o + c];
      const chroma = chromaOf(own[0], own[1], own[2]);
      for (let c = 0; c < 3; c++) px[c] = browned(own[c] * tint[c], own[c], c, sc, chroma);
      charred(px, own, x, y, d);
      // char is not one flat tone: brown black as in a photo, its shade comes and goes, the tooth shows and here and there it shines dully
      const dark = 1 - smooth(45, 85, 0.3 * px[0] + 0.6 * px[1] + 0.1 * px[2]);
      if (dark > 0) {
        const shade = 0.82 * (1 + 0.6 * (noise(x, y, 101, 0.35) - 0.5) + 0.45 * (noise(x, y, 102, 1.6) - 0.5)), shine = 14 * smooth(0.6, 0.85, noise(x, y, 103, 1.1));
        for (let c = 0; c < 3; c++) px[c] += (px[c] * shade * [1.03, 1, 0.95][c] + shine - px[c]) * dark;
      }
      applyCrust(px, 0, crustAt(x, y, d, blackMm(rag[2], fine), crust), chroma);
      for (let c = 0; c < 3; c++) data[o + c] = paper ? (px[c] * 255) / Math.max(1, paper[c]) : px[c];
    }
  }
}
