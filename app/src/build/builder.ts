/**
 * Builds layers into GPU-ready pieces, with caching. Rebuilds only when something that
 * affects the pixels changes (not on move/rotate). Scale changes are bucketed so dragging a
 * scale handle doesn't rebuild every frame; the renderer stretches the stale build meanwhile.
 */
import type { BuiltLayer, BuiltPiece, PieceSource, SourceContext } from './types';
import type { Layer, Project } from '../model/types';
import { resolveLook } from '../model/look';
import { getStyle } from '../model/styles';
import { pxPerMm } from '../model/units';
import { cutPiece } from '../cut';
import { rasterizePiece } from './rasterize';
import { imageBuildScaleCap, imageSources } from './imageSources';
import { letteringSources } from '../fonts/lettering';
import { shapeSources } from './shapes';

export function isPieceLayer(l: Layer): boolean {
  return l.kind === 'image' || l.kind === 'text' || l.kind === 'shape';
}

/** Quantise scale to 1/8-octave steps to limit rebuilds while scaling. */
export function bucketScale(s: number): number {
  const step = 8;
  return Math.pow(2, Math.round(Math.log2(Math.max(1e-3, s)) * step) / step);
}

export function buildScaleFor(layer: Layer): number {
  let s = bucketScale(layer.transform.scale);
  if (layer.kind === 'image') s = Math.min(s, imageBuildScaleCap(layer));
  return s;
}

/** Everything that changes pixels of the built pieces. */
export function buildKey(project: Project, layer: Layer): string {
  const look = resolveLook(project, layer);
  const { transform, name, visible, locked, opacity, elevationMm, ...rest } = layer;
  return JSON.stringify([rest, look, buildScaleFor(layer), project.canvas.dpi, project.styleId]);
}

type Listener = (layerId: string, built: BuiltLayer) => void;

export class LayerBuilder {
  private done = new Map<string, { key: string; built: BuiltLayer; gen: number }>();
  private pending = new Map<string, { key: string; promise: Promise<BuiltLayer | null> }>();
  private listeners = new Set<Listener>();
  private generation = 0;

  onBuilt(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Latest finished build for a layer (may be stale relative to the current layer state). */
  latest(layerId: string): BuiltLayer | undefined {
    return this.done.get(layerId)?.built;
  }

  isUpToDate(project: Project, layer: Layer): boolean {
    return this.done.get(layer.id)?.key === buildKey(project, layer);
  }

  /** Ensures a build for the current state is done or underway. Resolves with the result. */
  ensure(project: Project, layer: Layer): Promise<BuiltLayer | null> {
    if (!isPieceLayer(layer)) return Promise.resolve(null);
    const key = buildKey(project, layer);
    const d = this.done.get(layer.id);
    if (d && d.key === key) return Promise.resolve(d.built);
    const p = this.pending.get(layer.id);
    if (p && p.key === key) return p.promise;
    const gen = ++this.generation;
    const promise = this.build(project, layer, key)
      .then((built) => {
        const cur = this.pending.get(layer.id);
        if (cur && cur.key === key) this.pending.delete(layer.id);
        if (built) {
          const prevDone = this.done.get(layer.id);
          // Only replace if no newer build finished meanwhile.
          if (!prevDone || prevDone.gen < gen) {
            this.done.set(layer.id, { key, built, gen });
            this.listeners.forEach((f) => f(layer.id, built));
          }
        }
        return built;
      })
      .catch((err) => {
        console.error('build failed', layer.id, err);
        const cur = this.pending.get(layer.id);
        if (cur && cur.key === key) this.pending.delete(layer.id);
        return null;
      });
    this.pending.set(layer.id, { key, promise });
    return promise;
  }

  /** Drop cache entries for layers that no longer exist. */
  prune(layerIds: Set<string>): void {
    for (const id of [...this.done.keys()]) if (!layerIds.has(id)) this.done.delete(id);
  }

  clear(): void {
    this.done.clear();
    this.pending.clear();
  }

  isBusy(): boolean {
    return this.pending.size > 0;
  }

  private async build(project: Project, layer: Layer, key: string): Promise<BuiltLayer | null> {
    const style = getStyle(project.styleId);
    const look = resolveLook(project, layer, style);
    const buildScale = buildScaleFor(layer);
    const ctx: SourceContext = { project, style, pxPerMm: pxPerMm(project.canvas.dpi), buildScale, look };
    let sources: PieceSource[] = [];
    if (layer.kind === 'image') sources = await imageSources(layer, ctx);
    else if (layer.kind === 'text') sources = await letteringSources(layer, ctx);
    else if (layer.kind === 'shape') sources = await shapeSources(layer, ctx);
    const pieces: BuiltPiece[] = [];
    for (const src of sources) {
      const cut = cutPiece(src, ctx.pxPerMm);
      if (!cut.rings.length) continue;
      pieces.push(rasterizePiece(src, cut, ctx.pxPerMm));
      // keep the UI responsive between pieces
      await new Promise((r) => setTimeout(r, 0));
    }
    return { layerId: layer.id, buildScale, pieces, version: `${layer.id}:${hashString(key)}` };
  }
}

export function hashString(s: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}
