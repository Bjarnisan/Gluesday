/** What is too much work for the page's own thread when a photo is prepared. Runs in a worker (heavy.worker.ts), or on the spot where there is none. */
import { matLevels } from '../matter/photoMatter';
import { packSheets, type PackedSheets } from '../pack';
import { makePaperLevels } from '../paper';
import type { RtMesh } from '../scene';
import type { PaperTypeId } from '../../model/types';
import { paperTile, type PaperTile } from '../../three/material/paperTiles';

type Bytes = Uint8Array<ArrayBuffer>;
export interface HeavyJobs {
  /** The search tree over all triangles. */
  sheets: { ask: { meshes: RtMesh[]; flags: number[] }; get: PackedSheets };
  /** The paper's fine structure, every texture with its levels. */
  paper: { ask: object; get: Bytes[][] };
  /** Fibre mat number n with its levels. */
  mat: { ask: { n: number }; get: Bytes[] };
  /** The structure of papers that have one of their own (three/material/paperTiles.ts). */
  tiles: { ask: { ids: PaperTypeId[] }; get: (PaperTile | null)[] };
}
export type HeavyJob = { [K in keyof HeavyJobs]: { do: K } & HeavyJobs[K]['ask'] }[keyof HeavyJobs];

export function doHeavy(job: HeavyJob): HeavyJobs[keyof HeavyJobs]['get'] {
  if (job.do === 'sheets') return packSheets(job.meshes, job.flags);
  if (job.do === 'paper') return makePaperLevels();
  if (job.do === 'tiles') return job.ids.map(paperTile);
  return matLevels(job.n);
}

/** The memory of a result, to be handed over instead of copied. */
export function memoryOf(v: unknown): ArrayBuffer[] {
  if (v instanceof ArrayBuffer) return [v];
  if (ArrayBuffer.isView(v)) return [v.buffer as ArrayBuffer];
  return v && typeof v === 'object' ? [...new Set(Object.values(v).flatMap(memoryOf))] : [];
}
