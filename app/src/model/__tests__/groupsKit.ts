/**
 * Helpers for the layer-group tests (not a test file). Cards are described as nested arrays so a test reads like the
 * Layers list: `mk(['a', ['g_1', 'b', 'c'], 'd'])` is pieces a, b, c, d bottom to top with group g_1 holding b and c.
 */
import { produce, type Draft } from 'immer';
import type { Group, GroupSet, GroupedProject } from '../groups';
import type { GlueLayer, Layer, ShapeLayer, TapeLayer } from '../types';

export function mkLayer(id: string, over: Partial<ShapeLayer> = {}): ShapeLayer {
  return {
    id,
    kind: 'shape',
    name: id,
    visible: true,
    locked: false,
    transform: { x: 100, y: 100, rotation: 0, scale: 1, flipX: false },
    elevationMm: 0,
    opacity: 1,
    look: {},
    seed: 1,
    shape: 'rect',
    width: 100,
    height: 100,
    fill: { kind: 'color', color: '#b3202a' },
    ...over,
  };
}

export function mkTape(id: string, over: Partial<TapeLayer> = {}): TapeLayer {
  return { ...mkLayer(id), kind: 'tape', tape: 'clear', lengthMm: 40, widthMm: 19, color: '#f2ead0', pattern: 0, ...over } as unknown as TapeLayer;
}

export function mkGlue(id: string, over: Partial<GlueLayer> = {}): GlueLayer {
  return {
    ...mkLayer(id),
    kind: 'glue',
    transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
    glue: 'glue-stick',
    strokes: [{ points: [[10, 20], [30, 25]], widthMm: 9 }],
    ...over,
  } as unknown as GlueLayer;
}

export type Spec = string | [string, ...Spec[]];

export interface MkOpts {
  /** Overrides per piece id. */
  layers?: Record<string, Partial<ShapeLayer>>;
  /** Overrides per group id (visible, locked, name). */
  groups?: Record<string, Partial<Group>>;
  /** Ready-made layer objects that replace the generated ones. */
  objects?: Record<string, Layer>;
}

/** A minimal card: only what groups touch is real. */
export function bare(layers: Layer[], groups?: GroupSet): GroupedProject {
  const p = {
    format: 'gluesday',
    version: 1,
    id: 'p_test',
    name: 'Test card',
    createdAt: 1,
    updatedAt: 1,
    styleId: 'zine',
    canvas: { widthPx: 1500, heightPx: 1050, dpi: 300, presetId: 'a6' },
    layers,
    assets: {},
    referenceAssetIds: [],
  } as unknown as GroupedProject;
  if (groups) p.groups = groups;
  return p;
}

/** Builds a card from a nested description (see the file comment). */
export function mk(spec: readonly Spec[], opts: MkOpts = {}): GroupedProject {
  const layers: Layer[] = [];
  const list: Group[] = [];
  const parent: Record<string, string> = {};
  const walk = (items: readonly Spec[], holder: string | null): void => {
    for (const it of items) {
      if (typeof it === 'string') {
        layers.push(opts.objects?.[it] ?? mkLayer(it, opts.layers?.[it]));
        if (holder) parent[it] = holder;
      } else {
        const [gid, ...rest] = it;
        list.push({ id: gid, name: gid, visible: true, locked: false, ...opts.groups?.[gid] });
        if (holder) parent[gid] = holder;
        walk(rest, gid);
      }
    }
  };
  walk(spec, null);
  return bare(layers, list.length ? { v: 1, list, parent } : undefined);
}

export const ids = (p: Pick<GroupedProject, 'layers'>): string[] => p.layers.map((l) => l.id);

/** Runs a mutator through immer like the store does; returns the new card and what the mutator returned. */
export function run<R>(p: GroupedProject, fn: (d: Draft<GroupedProject>) => R): { next: GroupedProject; result: R } {
  let result!: R;
  const next = produce(p, (d) => {
    result = fn(d);
  });
  return { next, result };
}

/** The members of a group as a card describes them (deep, bottom to top), read straight from the parent record. */
export function membersOf(p: GroupedProject, gid: string): string[] {
  const par = p.groups?.parent ?? {};
  const inside = (id: string): boolean => {
    for (let g = par[id], n = 0; g !== undefined && n < 50; g = par[g], n++) if (g === gid) return true;
    return false;
  };
  return p.layers.filter((l) => inside(l.id)).map((l) => l.id);
}

/** A cloner like layerOps.cloneLayer: fresh id and seed, "copy" name, offset, unlocked. Ids count up from `start`. */
export function makeCloner(prefix = 'c', start = 1): (l: Layer) => Layer {
  let n = start;
  return (l) => {
    const c = structuredClone(l) as Layer;
    c.id = `${prefix}${n}`;
    c.seed = 1000 + n++;
    c.name = /copy( \d+)?$/.test(l.name) ? l.name : `${l.name} copy`;
    c.transform = { ...c.transform, x: c.transform.x + 10, y: c.transform.y + 10 };
    c.locked = false;
    return c;
  };
}
