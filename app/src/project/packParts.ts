/** Putting a card's file together, wherever it is done: in the worker (pack.worker.ts) or, without one, on the page (pack.ts). */
import { zipCard } from './zipFile';
import { cleanedOrSame } from '../assets/cleanImage';

/** One file in the card's zip. A blob is a picture (or another asset): it is written without camera notes. */
export interface FilePart {
  path: string;
  level: 0 | 6;
  from: Uint8Array | Blob;
}

/** The work itself, wherever it runs. The order of the parts is the order in the file. */
export async function packParts(parts: readonly FilePart[]): Promise<Uint8Array> {
  const files: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (const p of parts) files[p.path] = [p.from instanceof Uint8Array ? p.from : cleanedOrSame(new Uint8Array(await p.from.arrayBuffer())), { level: p.level }];
  return zipCard(files);
}

export type Job = { do: 'pack'; parts: readonly FilePart[] } | { do: 'clean'; bytes: Uint8Array };
export type PackJob = { no: number } & Job;
export type PackAnswer = { no: number; bytes?: Uint8Array; error?: string };

/** What the worker says to a job. */
export async function answer(job: PackJob): Promise<PackAnswer> {
  try {
    return { no: job.no, bytes: job.do === 'pack' ? await packParts(job.parts) : cleanedOrSame(job.bytes) };
  } catch (e) {
    return { no: job.no, error: String(e) };
  }
}
