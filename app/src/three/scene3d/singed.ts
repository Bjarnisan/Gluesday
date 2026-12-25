/**
 * The brown along an edge that was burnt, painted into a sheet's own picture for 3D paper (a photo paints its own: raytrace/shape/charred.ts edgeMarks;
 * Standard draws it in its shader). The same ramp as every burn in the program (burn/look.ts), with its ash and cracks (burn/crust.ts). Only for things
 * made since Project.burnedAs: what was burnt before is not painted at all.
 */
import { applyCrust, browned, chromaOf, crustAt, type Crust } from '../../burn/crust';
import { blackMm, rimScorch, scorchTint } from '../../burn/look';
import { ragAt } from '../../burn/rag';
import { fbm2D } from '../../geometry/noise';

/** Scorch reaches so far in from the edge, mm, from here to there, and is so brown at the char (as the photo has it). */
const FROM_MM = 2, TO_MM = 7, SCORCH = 0.8;

/**
 * Browns `data` (RGBA, w x h) in place. `inMm`: how far a texel lies inside the paper's edge (mm); `at`: where it lies on the sheet (mm).
 * `paper` (sRGB 0..255): the picture is not the paper's colour but what that is multiplied by (the card).
 */
export function singe(data: Uint8Array | Uint8ClampedArray, w: number, h: number, inMm: (i: number, j: number) => number, at: (i: number, j: number) => [number, number], paper?: readonly [number, number, number]): void {
  const tint: [number, number, number] = [1, 1, 1], rag = [0, 0, 0, 0], own = [0, 0, 0], px = new Uint8ClampedArray(3);
  const crust: Crust = { ash: 0, crack: 0, flake: 0 };
  const noise = (x: number, y: number, seed: number, mm: number): number => Math.min(1, Math.max(0, 0.5 + 0.65 * fbm2D(x, y, seed, mm, 2)));
  for (let j = 0; j < h; j++)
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
      applyCrust(px, 0, crustAt(x, y, d, blackMm(rag[2], fine), crust), chroma);
      for (let c = 0; c < 3; c++) data[o + c] = paper ? (px[c] * 255) / Math.max(1, paper[c]) : px[c];
    }
}
