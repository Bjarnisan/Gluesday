/**
 * EXPERIMENT (spill): what stays on the card, as part of the project (so it is one undo step and comes back with it).
 * `v` is the seam for later; the field is not yet part of model/types.ts and the renderer does not know it.
 */
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { useStore } from '../state/store';
import type { Project } from '../model/types';
import type { Marks } from './sim';

export interface Moved {
  id: string;
  dx: number;
  dy: number;
  rot: number;
  lift: number;
}

export interface SpillRecord {
  v: 1;
  n: number;
  data: string;
  moved: Moved[];
}

const FIELDS: [keyof Marks, number, number][] = [
  ['s', 500, 1],
  ['film', 80, 1],
  ['stain', 90, 1],
  ['tide', 180, 1],
  ['wetMax', 255, 1],
  ['dye', 110, 3],
  ['pill', 255, 1],
];

export function encodeMarks(m: Marks, n: number): string {
  const size = FIELDS.reduce((a, [, , c]) => a + c * n, 0);
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const [name, scale] of FIELDS) {
    const f = m[name];
    for (let i = 0; i < f.length; i++) bytes[at + i] = Math.max(0, Math.min(255, Math.round(f[i] * scale)));
    at += f.length;
  }
  return btoa(strFromU8(deflateSync(bytes, { level: 5 }), true));
}

export function decodeMarks(data: string, n: number): Marks | null {
  const bytes = inflateSync(strToU8(atob(data), true));
  if (bytes.length !== FIELDS.reduce((a, [, , c]) => a + c * n, 0)) return null;
  const out = {} as Marks;
  let at = 0;
  for (const [name, scale, per] of FIELDS) {
    const f = new Float32Array(n * per);
    for (let i = 0; i < f.length; i++) f[i] = bytes[at + i] / scale;
    out[name] = f;
    at += f.length;
  }
  return out;
}

export const spillOf = (p: Project): SpillRecord | undefined => (p as Project & { spill?: SpillRecord }).spill;

export function keep(record: SpillRecord, label: string): void {
  useStore.getState().updateProject((d) => void ((d as Project & { spill?: SpillRecord }).spill = record), { label });
}
