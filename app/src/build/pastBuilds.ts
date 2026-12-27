/**
 * The last few finished builds of every layer, by their build key, so that undo, redo and going back to a setting do not
 * make them again (build/builder.ts). A build under a key is what the builder would make again for that key (it never
 * rebuilds a layer whose key is unchanged), so these are the same pixels. Held up to a number of bytes, oldest dropped first.
 */
import type { BuiltLayer } from './types';

/** Old builds of one layer at most. */
const PER_LAYER = 6;

/** Bytes a build holds in pixels and fields (each buffer counted once). */
export function buildBytes(built: BuiltLayer): number {
  const seen = new Set<unknown>();
  let n = 0;
  const walk = (v: unknown): void => {
    if (typeof v !== 'object' || v === null) return;
    if (ArrayBuffer.isView(v)) {
      if (!seen.has(v.buffer)) n += v.buffer.byteLength;
      seen.add(v.buffer);
      return;
    }
    if (seen.has(v)) return;
    seen.add(v);
    // outlines and other lists of numbers: many small arrays, counted roughly instead of one by one
    if (Array.isArray(v)) {
      if (typeof v[0] === 'number') n += v.length * 8;
      else for (const e of v) walk(e);
      return;
    }
    const pic = v as { width?: unknown; height?: unknown; close?: unknown; getContext?: unknown };
    if (typeof pic.width === 'number' && typeof pic.height === 'number' && (pic.close || pic.getContext)) {
      n += pic.width * pic.height * 4;
      return;
    }
    for (const e of Object.values(v)) walk(e);
  };
  walk(built.pieces);
  walk(built.craft);
  walk(built.seam);
  return n;
}

export class PastBuilds {
  /** `layerId\n key` -> build, oldest first. */
  private kept = new Map<string, { layerId: string; built: BuiltLayer; bytes: number }>();
  private total = 0;

  constructor(readonly maxBytes: number, readonly perLayer = PER_LAYER) {}

  get bytes(): number {
    return this.total;
  }

  get size(): number {
    return this.kept.size;
  }

  put(layerId: string, key: string, built: BuiltLayer): void {
    if (this.maxBytes <= 0) return;
    const id = `${layerId}\n${key}`;
    this.drop(id);
    const bytes = buildBytes(built);
    if (bytes > this.maxBytes) return;
    this.kept.set(id, { layerId, built, bytes });
    this.total += bytes;
    let mine = 0;
    for (const e of this.kept.values()) if (e.layerId === layerId) mine++;
    for (const [k, e] of this.kept) {
      const over = mine > this.perLayer && e.layerId === layerId;
      if (!over && this.total <= this.maxBytes) continue;
      if (over) mine--;
      this.drop(k);
    }
  }

  /** The build of this state, still kept (and now the newest). */
  get(layerId: string, key: string): BuiltLayer | null {
    const id = `${layerId}\n${key}`;
    const e = this.kept.get(id);
    if (!e) return null;
    this.kept.delete(id);
    this.kept.set(id, e);
    return e.built;
  }

  /** The build of this state, taken out (it is the layer's current one again). */
  take(layerId: string, key: string): BuiltLayer | null {
    const id = `${layerId}\n${key}`;
    const e = this.kept.get(id);
    if (!e) return null;
    this.drop(id);
    return e.built;
  }

  clear(): void {
    this.kept.clear();
    this.total = 0;
  }

  private drop(id: string): void {
    const e = this.kept.get(id);
    if (!e) return;
    this.total -= e.bytes;
    this.kept.delete(id);
  }
}
