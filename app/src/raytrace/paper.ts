/** The 3D paper material's own numbers and textures (three/material), in the form the tracer reads: both 3D modes show one paper. */
import type { PaperPbr } from '../three/material/params';
import { CRUMPLE_CELLS, FIBRE_TILE_MM, FORM_CELLS, TOOTH_CELLS, crumpleData, facetData, fibreData, formData, toothData } from '../three/material/textures';
import type { RtPaper } from './scene';

/** Level 0 is n x n RGBA8; every further level averages 2 x 2 texels, down to 1 x 1. */
export function mipChain(top: Uint8Array<ArrayBuffer>, n: number): Uint8Array<ArrayBuffer>[] {
  const out = [top];
  for (let s = n; s > 1; s >>= 1) {
    const a = out[out.length - 1], h = s >> 1, b = new Uint8Array(h * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 4; c++) {
      const i = (2 * y * s + 2 * x) * 4 + c;
      b[(y * h + x) * 4 + c] = (a[i] + a[i + 4] + a[i + s * 4] + a[i + s * 4 + 4] + 2) >> 2;
    }
    out.push(b);
  }
  return out;
}

/** Twice the size, every texel four times (slopes are kept as they are: they are per mm, not per texel). */
export function doubled(a: Uint8Array<ArrayBuffer>, n: number): Uint8Array<ArrayBuffer> {
  const s = new Uint32Array(a.buffer, a.byteOffset, n * n), o = new Uint32Array(4 * n * n);
  for (let y = 0; y < 2 * n; y++) for (let x = 0; x < 2 * n; x++) o[y * 2 * n + x] = s[(y >> 1) * n + (x >> 1)];
  return new Uint8Array(o.buffer);
}

let made: Uint8Array<ArrayBuffer>[][] | null = null;
export const makePaperLevels = (): Uint8Array<ArrayBuffer>[][] => [fibreData(1024), toothData(1024), formData(1024), doubled(crumpleData(512), 512), facetData(1024)].map((d) => mipChain(d, 1024));
/** Fibre, tooth, formation, crumple, foil facets: 1024 px each, with their mip levels. Made once per page. */
export function paperLevels(): Uint8Array<ArrayBuffer>[][] {
  return (made ??= makePaperLevels());
}
/** The same, made by a worker (photo/heavy.ts). */
export async function paperLevelsFrom(make: () => Promise<Uint8Array<ArrayBuffer>[][]>): Promise<void> {
  if (!made) made = await make();
}

export function paperDetailOf(p: PaperPbr, seed: number): RtPaper {
  return {
    fibre: { tileMm: FIBRE_TILE_MM * p.fibreScale, slope: p.fibreSlope, diffuse: p.fibreDiffuse, cv: p.fibreCv },
    tooth: { tileMm: TOOTH_CELLS * p.toothMm, slope: p.toothSlope, diffuse: p.toothDiffuse },
    form: { tileMm: FORM_CELLS * p.formMm, mottleCv: p.mottleCv, blotchCv: p.blotchCv, glossMottle: p.glossMottle },
    lightFibres: p.lightFibres * 0.5, // (as in three/material/index.ts)
    darkFlecks: p.darkFlecks,
    specks: p.specks,
    fleckTint: p.fleckTint,
    cavity: p.cavity,
    crumple: { tileMm: CRUMPLE_CELLS * p.crumpleMm, slope: p.crumpleSlope },
    seed: ((seed >>> 0) % 9973) / 9973,
  };
}
