import { smoothedPicture, smoothedReady } from '../../raytrace/smoothed';
/**
 * The shared detail textures. Made once per page (about 0.3 s of CPU, on first use), shared by every piece and paper type:
 * the papers differ only in scale and amplitude, pieces in offset and grain angle (uniforms).
 *
 *   fibre    1024^2, FIBRE_TILE_MM wide: crossing 40 um fibres            RG slope, B slope^2, A height
 *   tooth    512^2, TOOTH_CELLS bumps per tile (felt tooth, cold press, coating peel)      same packing
 *   form     1024^2, FORM_CELLS flocs per tile   R flocs (sheet/flocs.ts, on a tile of its own length; photos have others), G light fibres, B dark shives, A large mottle
 *   crumple  512^2, about 8 soft facets per tile: tissue                   same packing as fibre
 *   facets   1024^2, FACET_CELLS large facets per tile: foil, crumpled sheets   same packing; made when the first such sheet appears
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import type { Texture } from 'three';
import type { PaperTypeId } from '../../model/types';
import { flocField } from '../../sheet/flocs';
import { getPaperSurface, getPaperType } from '../../model/papers';
import { formTile, hasTile, keepTile, paperTile, reliefTile, standardTile, tileMade, type PaperTile } from './paperTiles';
import { FACET_CELLS, addNoise, blur, crumpleHeight, facetData, layFibres, mulberry32, packRelief, packScalar, strokes } from './noise';

export const FIBRE_TILE_MM = 12.288;
export const TOOTH_CELLS = 32;
export const FORM_CELLS = 12;
export const CRUMPLE_CELLS = 8;
export { FACET_CELLS, facetData };

export interface PaperTextures {
  fibre: Texture;
  tooth: Texture;
  form: Texture;
  crumple: Texture;
}

function tex(data: Uint8Array<ArrayBuffer>, n: number, name: string): Texture {
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  t.name = name;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export function fibreData(n = 1024): Uint8Array<ArrayBuffer> {
  const px = n / FIBRE_TILE_MM;
  const h = layFibres(n, { count: 22000, minLen: 0.5 * px, maxLen: 2.4 * px, radius: Math.max(1.1, 0.022 * px), spread: 0.6, depth: 2.5 }, mulberry32(11));
  // the slow part would repeat visibly over a card: keep only what is finer than ~0.5 mm
  const low = blur(h, n, Math.round(0.25 * px));
  for (let i = 0; i < h.length; i++) h[i] -= low[i];
  return packRelief(blur(h, n, 1), n);
}

export function toothData(n = 512): Uint8Array<ArrayBuffer> {
  const r = mulberry32(23);
  const h = new Float32Array(n * n);
  addNoise(h, n, TOOTH_CELLS, TOOTH_CELLS, 1, r);
  addNoise(h, n, TOOTH_CELLS * 2, TOOTH_CELLS * 2, 0.35, r);
  addNoise(h, n, TOOTH_CELLS / 2, TOOTH_CELLS / 2, 0.35, r);
  // rounded hills with narrower valleys, as a felt leaves them
  for (let i = 0; i < h.length; i++) h[i] = h[i] > 0 ? h[i] * 0.8 : h[i] * 1.25;
  return packRelief(h, n);
}

export function formData(n = 1024): Uint8Array<ArrayBuffer> {
  const r = mulberry32(37);
  const out = new Uint8Array(n * n * 4);
  const f = new Float32Array(n * n);
  addNoise(f, n, FORM_CELLS, FORM_CELLS, 1, r);
  // nearly the same power in every octave from flocs (some mm) down to speckle (some 0.1 mm)
  for (const k of [2, 4, 8, 16]) addNoise(f, n, FORM_CELLS * k, FORM_CELLS * k, 0.8, r);
  packScalar(f, out, 0);
  const light = strokes(n, 1500, 10, 60, 1.3, r);
  const dark = strokes(n, 420, 2, 12, 1.25, r);
  for (let i = 0; i < f.length; i++) {
    out[i * 4 + 1] = Math.round(Math.min(1, light[i]) * 255);
    out[i * 4 + 2] = Math.round(Math.min(1, dark[i]) * 255);
  }
  const m = new Float32Array(n * n);
  addNoise(m, n, 3, 3, 1, r);
  addNoise(m, n, 7, 7, 0.7, r);
  packScalar(m, out, 3);
  return out;
}

export function crumpleData(n = 512): Uint8Array<ArrayBuffer> {
  return packRelief(blur(crumpleHeight(n, mulberry32(51)), n, Math.round(n / 200)), n);
}

/** The clouds Standard draws, in R. */
let clouds: Float32Array | null = null;
function withClouds(data: Uint8Array<ArrayBuffer>, n: number): Uint8Array<ArrayBuffer> {
  clouds ??= flocField(1024);
  const step = 1024 / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[4 * (j * n + i)] = Math.round(255 * clouds[(j * 1024 + i) * step]);
  return data;
}

/** The tile of a paper with all its textures: for a worker, so that a page that gets it has nothing left to work out (felt). */
export function readyTile(id: PaperTypeId): PaperTile | null {
  const t = paperTile(id);
  if (t && !t.ready && id === 'felt') t.ready = { relief: reliefTile(t), form: withClouds(formTile(t, getPaperSurface(id).formMm), t.n), standard: standardTile(t) };
  return t;
}

let shared: PaperTextures | null = null;
const own = new Map<PaperTypeId, OwnTextures>();

/** Relief and formation of a paper with a tile of its own (paperTiles.ts); null for the others. */
export interface OwnTextures {
  mm: number;
  tooth: Texture;
  form: Texture;
}
export function ownTextures(id: PaperTypeId, flocMm: number): OwnTextures | null {
  const t = paperTile(id);
  if (!t) return null;
  let o = own.get(id);
  if (!o) own.set(id, (o = { mm: t.mm, tooth: tex(reliefTile(t), t.n, `paper-${id}-relief`), form: tex((t.ready?.flocMm ?? flocMm) === flocMm && t.ready ? t.ready.form : withClouds(formTile(t, flocMm), t.n), t.n, `paper-${id}-form`) }));
  return o;
}
let facets: Texture | null = null;
let foilFacets: Texture | null = null;

let folds: DataTexture | null = null;
/** The large crumpled sheet that wrinkles with the mark are cut from (sheet/folds.ts): flat until it has come. */
export function foldsTexture(): Texture {
  if (folds) return folds;
  const t = (folds = new DataTexture(smoothedPicture().slice(), 1024, 1024, RGBAFormat, UnsignedByteType));
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  void smoothedReady().then(() => {
    (t.image.data as Uint8Array).set(smoothedPicture());
    t.needsUpdate = true;
  });
  return t;
}

/** What a sheet asks for here that takes long: the tile of its paper with its textures (half a second and more), and the facets of foil or of a flattened sheet (0.3 s). */
export interface PatternAsk { id: PaperTypeId; flocMm: number; facets: 'foil' | 'sheet' | null }
export type PatternJob = { tile: PaperTypeId; flocMm: number } | { facets: 'foil' | 'sheet' };
export type Pattern = { tile: PaperTile } | { facets: Uint8Array<ArrayBuffer> };
/** May a sheet of this paper ask for something that is not there yet? (Most do not: the whole question costs a look at the sheet's picture.) */
export const mayLack = (id: PaperTypeId, wrinkled: boolean): boolean => (hasTile(id) && !own.has(id) && !tileMade(id)?.ready) || (getPaperType(id).metallic ? !foilFacets : wrinkled && !facets);
/** What is not there yet of all this, each once. Of two sheets of one paper the first says how: it is the one that would have had it made. */
export function patternsToMake(asks: Iterable<PatternAsk>): PatternJob[] {
  const out = new Map<string, PatternJob>();
  for (const { id, flocMm, facets: f } of asks) {
    if (hasTile(id) && !own.has(id) && !tileMade(id)?.ready && !out.has(id)) out.set(id, { tile: id, flocMm });
    if (f && !(f === 'foil' ? foilFacets : facets) && !out.has(f)) out.set(f, { facets: f });
  }
  return [...out.values()];
}
/** One of them, all worked out: for a worker. */
export function makePattern(job: PatternJob): Pattern {
  if ('facets' in job) return { facets: facetData(1024, job.facets === 'foil') };
  const t = paperTile(job.tile)!;
  return { tile: { ...t, ready: { relief: reliefTile(t), form: withClouds(formTile(t, job.flocMm), t.n), flocMm: job.flocMm } } };
}
/** ... and taken in by the page, which has nothing left to work out then. */
export function keepPattern(job: PatternJob, got: Pattern): void {
  if ('tile' in job && 'tile' in got) keepTile(job.tile, got.tile);
  else if ('facets' in job && 'facets' in got) {
    if (job.facets === 'foil') foilFacets ??= tex(got.facets, 1024, 'paper-foil');
    else facets ??= tex(got.facets, 1024, 'paper-facets');
  }
}

/** Relief of foil, and of a crumpled and flattened sheet (paper.wrinkle). */
export function facetTexture(foil = false): Texture {
  return foil ? (foilFacets ??= tex(facetData(), 1024, 'paper-foil')) : (facets ??= tex(facetData(1024, false), 1024, 'paper-facets'));
}

/** The pixels of the shared set (also worked out off the page, texturesWorker.ts). */
export function paperData() {
  return { fibre: fibreData(), tooth: toothData(), form: withClouds(formData(), 1024), crumple: crumpleData() };
}

/** The shared set (made on first use). Never disposed with a piece: call disposePaperTextures when the renderer goes away. */
export function paperTextures(data?: ReturnType<typeof paperData>): PaperTextures {
  if (!shared) {
    const d = data ?? paperData();
    shared = { fibre: tex(d.fibre, 1024, 'paper-fibre'), tooth: tex(d.tooth, 512, 'paper-tooth'), form: tex(d.form, 1024, 'paper-formation'), crumple: tex(d.crumple, 512, 'paper-crumple') };
  }
  return shared;
}

/** Makes the shared set in a worker, so that the page does not stand still for it (about 0.3 s of CPU, more on a slow one). */
export async function warmPaperTextures(): Promise<void> {
  if (shared || typeof Worker === 'undefined') return;
  const worker = new Worker(new URL('./texturesWorker.ts', import.meta.url), { type: 'module' });
  try {
    paperTextures(
      await new Promise<ReturnType<typeof paperData>>((done, fail) => {
        worker.onmessage = (e) => done(e.data);
        worker.onerror = fail;
      }),
    );
  } catch (e) {
    console.warn('paper textures: made on the page instead', e);
  } finally {
    worker.terminate();
  }
}

export function disposePaperTextures(): void {
  folds?.dispose();
  folds = null;
  facets?.dispose();
  foilFacets?.dispose();
  facets = foilFacets = null;
  for (const o of own.values()) for (const t of [o.tooth, o.form]) t.dispose();
  own.clear();
  if (!shared) return;
  for (const t of Object.values(shared)) t.dispose();
  shared = null;
}
