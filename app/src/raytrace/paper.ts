/** The 3D paper material's own numbers and textures (three/material), in the form the tracer reads: both 3D modes show one paper. */
import type { PaperPbr } from '../three/material/params';
import { CRUMPLE_CELLS, FIBRE_TILE_MM, FORM_CELLS, TOOTH_CELLS, crumpleData, facetData, fibreData, formData, toothData } from '../three/material/textures';
import { formTile, paperTile, reliefTile, warmSpecks } from '../three/material/paperTiles';
import type { PaperTypeId } from '../model/types';
import { fleckOf } from '../sheet/foilRelief';
import { smoothedPicture } from './smoothed';
import { luminance, type RtPaper, type V3 } from './scene';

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

let made: Uint8Array<ArrayBuffer>[][] | null = null, smooth: Uint8Array<ArrayBuffer>[] | null = null;
export const makePaperLevels = (): Uint8Array<ArrayBuffer>[][] => [fibreData(1024), toothData(1024), formData(1024), doubled(crumpleData(512), 512), facetData(1024)].map((d) => mipChain(d, 1024));
/** Fibre, tooth, formation, crumple, foil facets, a sheet smoothed out again: 1024 px each, with their mip levels. Made once per page (the last: when it has come). */
export function paperLevels(): Uint8Array<ArrayBuffer>[][] {
  const last = smoothedPicture();
  if (!smooth || last !== smooth[0]) smooth = mipChain(last, 1024);
  return [...(made ??= makePaperLevels()), smooth];
}
/** The same, made by a worker (photo/heavy.ts). */
export async function paperLevelsFrom(make: () => Promise<Uint8Array<ArrayBuffer>[][]>): Promise<void> {
  if (!made) made = await make();
}

/** How many layers every paper shares (paperLevels); after them two for each paper with a structure of its own: relief, then clouds and strands. */
export const SHARED_LAYERS = 6;
const own = new Map<PaperTypeId, Uint8Array<ArrayBuffer>[][]>();
/** Those two, with their levels. Made when a card first has such a paper. */
export function ownLevels(id: PaperTypeId, flocMm: number): Uint8Array<ArrayBuffer>[][] {
  let l = own.get(id);
  if (!l) own.set(id, (l = [reliefTile(paperTile(id)!), formTile(paperTile(id)!, flocMm)].map((d) => mipChain(d, 1024))));
  return l;
}
/** In a photo a white bit of grey board shows from a paler place of the tile on than in the other views: there the bits were lost in the grain. */
export const BIT_FROM = 0.56, BIT_FULL = 0.68;
/** How light grey board is on average, bits of other paper and all (surface.ts withStrands, in light and dark only). */
function bitsMean(id: PaperTypeId, L: number, tint: number, paleK: number, darkK: number): number {
  const { pale, dark } = paperTile(id)!, step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  let sum = 0, n = 0;
  for (let i = 0; i < pale.length; i += 7, n++) {
    const p = pale[i], ochre = step(0.25, 0.55, Math.min(p, dark[i])), d = dark[i] * (1 - ochre), c = L + (L ** 0.75 - L) * Math.min(1, p * paleK), white = c + (0.76 - c) * step(BIT_FROM, BIT_FULL, p);
    sum += (c + 0.85 * (white + (0.34 - white) * ochre - c)) * (1 - 0.5 * step(0.68, 0.84, d)) * (1 - Math.min(1, d * darkK) * (1 - tint));
  }
  return sum / n;
}
const shares = new Map<PaperTypeId, [number, number]>();
/**
 * What keeps the sheet at its own colour (three/material/paperTiles.ts tileTone is meant for the same, but takes the two copies of the tile for
 * specks: crepe, which is all ridge and trough, came out 7 % too light). Here the two are laid over each other and counted.
 */
function toneOf(id: PaperTypeId, colour: V3, tint: V3, paleK: number, darkK: number): number {
  let s = shares.get(id);
  if (!s) {
    const { pale, dark, single } = paperTile(id)!, under = single ? 0 : 0.85, n = pale.length;
    s = [0, 0];
    for (let i = 0; i < n; i += 3) {
      const j = (i * 7919 + 4321) % n;
      s[0] += Math.max(pale[i], under * pale[j]);
      s[1] += Math.max(dark[i], under * dark[j]);
    }
    shares.set(id, (s = [(3 * s[0]) / n, (3 * s[1]) / n]));
  }
  const L = Math.max(luminance(colour), 1e-3);
  if (warmSpecks(id)) return L / bitsMean(id, L, luminance(tint), paleK, darkK);
  return 1 / ((1 + paleK * s[0] * ((0.45 * (1 - L)) / L)) * (1 - darkK * s[1] * (1 - luminance(tint))));
}
/** The same sheet with the paper's own structure in it, if it has one. */
export function withOwn(d: RtPaper, id: PaperTypeId, p: PaperPbr, colour: V3, grain: () => number): RtPaper {
  const t = paperTile(id);
  if (!t) return d;
  return { ...d, own: id, grain: grain(), ownTone: toneOf(id, colour, p.fleckTint, d.lightFibres, d.darkFlecks), tooth: { ...d.tooth, tileMm: t.mm, slope: p.ownSlope } };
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
    seed: fleckOf(seed),
  };
}
