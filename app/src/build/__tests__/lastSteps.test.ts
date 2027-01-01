/**
 * The last steps of a piece done by the worker that makes it (builder.ts, pieceJobs.ts `last`): its worn corners and the map of its
 * shadow. Bit for bit what the page makes, and only where nothing else is put on the piece in between.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyGrid, encodeBurn } from '../../model/burn';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import type { Project, ShapeLayer } from '../../model/types';
import { pxPerMm } from '../../model/units';
import { layerWornChance } from '../../model/wornCorners';
import { packMap, shadowSize } from '../../render/shadowMap';
import { LayerBuilder } from '../builder';
import { buildBytes } from '../pastBuilds';
import type { BuiltLayer } from '../types';
import { PieceWorkerPool } from '../worker/pool';
import { InProcessWorker } from './fakeWorker';

const m = vi.hoisted(() => ({ pool: null as unknown }));
vi.mock('../worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));

const workers: InProcessWorker[] = [];
beforeEach(() => {
  workers.length = 0;
  m.pool = new PieceWorkerPool(2, () => {
    const w = new InProcessWorker();
    workers.push(w);
    return w as unknown as Worker;
  });
});
const asks = () => workers.flatMap((w) => w.received).flatMap((q) => (q.type === 'build' || q.type === 'raster' ? [!!q.last] : []));

function card(seed: number, more: Partial<ShapeLayer> = {}): { p: Project; l: ShapeLayer } {
  const p = { ...createProject({ dpi: 80 }), id: 'one card' };
  p.finish = { ...p.finish, handling: 0.6 };
  const l = { ...createShapeLayer(p, seed % 3 ? 'rect' : 'star', '#b03a2e'), id: `l${seed}`, seed, width: 150, height: 110, ...more };
  // (much handled by a child, so that many a corner is worn)
  l.look = { ...l.look, paper: { ...l.look.paper, wrinkle: 1 }, cut: { ...l.look.cut, skill: 0.1 } };
  p.layers = [l];
  return { p, l };
}

/** Every byte of the pieces, the shadow map apart. */
function print(b: BuiltLayer): string {
  let h = 2166136261;
  const eat = (a: ArrayBufferView | string): void => {
    const bytes = typeof a === 'string' ? new TextEncoder().encode(a) : new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  };
  for (const q of b.pieces) {
    for (const [name, d] of Object.entries({ albedo: q.albedo.data, plain: q.plain?.data, soft: q.soft?.data, fields: q.fields, glue: q.glue, worn: q.worn })) if (d) eat(name), eat(d);
    eat(JSON.stringify([q.key, q.x, q.y, q.width, q.height, q.pad, q.rings, q.version, q.creases ?? null, q.grainAngle ?? null, q.elevationMm, q.seed]));
  }
  return `${b.pieces.length} ${b.version} ${h}`;
}
const made = (p: Project, l: ShapeLayer, inWorkers: boolean) => new LayerBuilder({ workers: inWorkers, quickLooks: false, pastBytes: 200e6 }).ensure(p, l);
/** The map of each piece is the one the renderer asks for (render/Renderer.ts coverage). */
function shadesFit(p: Project, b: BuiltLayer): void {
  for (const q of b.pieces) {
    expect(q.shade!.of).toBe(q.fields);
    const { of: _of, ...shade } = q.shade!;
    expect(shade).toEqual(packMap(q.fields, q.width, q.height, ...shadowSize(q.paper, pxPerMm(p.canvas.dpi), b.buildScale)));
  }
}

describe('the last steps in the piece workers', () => {
  it('make every byte the page makes, with worn corners and without, whatever the glue', async () => {
    let worn = 0, whole = 0;
    for (let seed = 1; seed <= 14; seed++) {
      const { p, l } = card(seed);
      if (seed % 5 === 0) l.look = { ...l.look, glue: { ...l.look.glue, type: 'tape-corners' } };
      if (seed === 7) l.look = { ...l.look, cut: { ...l.look.cut, tool: 'knife' } };
      expect(layerWornChance(p, l, resolveLook(p, l))).toBeGreaterThan(0);
      const there = (await made(p, l, true))!, here = (await made(p, l, false))!;
      expect(print(there)).toBe(print(here));
      shadesFit(p, there);
      expect(here.pieces.some((q) => q.shade)).toBe(false);
      for (const q of there.pieces) q.worn ? worn++ : whole++;
    }
    expect(asks().length).toBeGreaterThan(10);
    expect(asks().every(Boolean)).toBe(true);
    expect(Math.min(worn, whole)).toBeGreaterThan(2);
  }, 120_000);

  it('are left to the page where something is put on the piece first, and the cut kept for that has no corners', async () => {
    const g = emptyGrid(-30, -30, 4, 15, 15);
    for (let k = 0; k < 225; k++) g.scorch[k] = 160;
    const burn = encodeBurn(g);
    for (const seed of [1, 2, 4, 5, 8]) {
      const { p, l } = card(seed), burnt = { ...l, burn }, q = { ...p, layers: [burnt] };
      const want = print((await made(q, burnt, false))!), before = asks().length;
      expect(print((await made(q, burnt, true))!)).toBe(want);
      expect(asks().slice(before).some(Boolean)).toBe(false);
      // the same on a piece that was made whole before: its kept cut is burnt
      const b = new LayerBuilder({ quickLooks: false, pastBytes: 200e6, rapidMs: 0 });
      const bare = (await b.ensure(p, l))!, seen = print(bare);
      const got = (await b.ensure(q, burnt))!;
      expect(b.timings.at(-1)!.path).toBe('kept');
      expect(print(got)).toBe(want);
      expect(got.pieces.every((x) => !x.shade || x.shade.of !== x.fields)).toBe(true);
      // (what was made for the unburnt piece is not good any more, and would hold all its fields)
      expect(bare.pieces.some((x) => x.shade)).toBe(true);
      expect(got.pieces.filter((x) => x.shade)).toEqual([]);
      expect(print(bare)).toBe(seen);
    }
  }, 120_000);

  it('count in the bytes of the piece, and add little to them', async () => {
    const { p, l } = card(3);
    const b = (await made(p, l, true))!, without = { ...b, pieces: b.pieces.map(({ shade: _shade, ...q }) => q) };
    const more = buildBytes(b) - buildBytes(without);
    expect(more).toBeGreaterThan(0);
    expect(more).toBeLessThan(0.1 * buildBytes(without));
  });
});
