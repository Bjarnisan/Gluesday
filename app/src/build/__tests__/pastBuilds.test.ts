/** Earlier builds are kept by key, so going back to a state gives the very same build without making it again. */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import type { Project, ShapeLayer } from '../../model/types';
import { LayerBuilder } from '../builder';
import { buildBytes, PastBuilds } from '../pastBuilds';
import type { BuiltLayer } from '../types';

function card(): { p: Project; l: ShapeLayer } {
  const p = createProject();
  const l = createShapeLayer(p, 'star', '#b03a2e');
  l.transform = { ...l.transform, scale: 0.25 };
  p.layers.push(l);
  return { p, l };
}

const recut = (p: Project, l: ShapeLayer, seed: number): { p: Project; l: ShapeLayer } => {
  const next = { ...l, seed };
  return { p: { ...p, layers: [next] }, l: next };
};

const fake = (bytes: number): BuiltLayer => ({ layerId: 'a', buildScale: 1, version: 'v', pieces: [{ fields: new Float32Array(bytes / 4) } as never] });

describe('earlier builds', () => {
  it('are given back for the same key, the very same object, without building', async () => {
    const b = new LayerBuilder({ workers: false, pastBytes: 100e6, rapidMs: 0 });
    const a = card();
    const first = await b.ensure(a.p, a.l);
    const c = recut(a.p, a.l, a.l.seed + 1);
    const second = await b.ensure(c.p, c.l);
    expect(second!.version).not.toBe(first!.version);
    const builds = b.timings.length;
    const heard: BuiltLayer[] = [];
    b.onBuilt((_, built) => heard.push(built));
    expect(await b.ensure(a.p, a.l)).toBe(first);
    expect(b.latest(a.l.id)).toBe(first);
    expect(await b.ensure(c.p, c.l)).toBe(second);
    expect(b.timings.length).toBe(builds);
    await Promise.resolve();
    expect(heard.map((h) => h === first || h === second)).toEqual([true, true]);
    expect(heard[1]).toBe(second);
  }, 60_000);

  it('come back for a deleted layer that is restored, and are gone after clear', async () => {
    const b = new LayerBuilder({ workers: false, pastBytes: 100e6 });
    const a = card();
    const first = await b.ensure(a.p, a.l);
    b.prune(new Set());
    expect(b.latest(a.l.id)).toBeUndefined();
    expect(await b.ensure(a.p, a.l)).toBe(first);
    expect(b.timings.length).toBe(1);
    b.clear();
    await b.ensure(a.p, a.l);
    expect(b.timings.length).toBe(2);
  }, 60_000);

  it('are not kept by a builder that was not asked to', async () => {
    const b = new LayerBuilder({ workers: false, rapidMs: 0 });
    const a = card();
    await b.ensure(a.p, a.l);
    const c = recut(a.p, a.l, a.l.seed + 1);
    await b.ensure(c.p, c.l);
    await b.ensure(a.p, a.l);
    expect(b.timings.length).toBe(3);
  }, 60_000);

  it('stay under the bytes and the number per layer, oldest dropped first', () => {
    const past = new PastBuilds(4000);
    expect(buildBytes(fake(400))).toBe(400);
    for (let i = 0; i < 8; i++) past.put('a', `k${i}`, fake(400));
    expect(past.size).toBe(6);
    expect(past.take('a', 'k1')).toBeNull();
    expect(past.take('a', 'k2')).not.toBeNull();
    for (let i = 0; i < 8; i++) past.put('b', `k${i}`, fake(800));
    expect(past.bytes).toBeLessThanOrEqual(4000);
    expect(past.take('b', 'k7')).not.toBeNull();
    past.put('c', 'huge', fake(8000));
    expect(past.take('c', 'huge')).toBeNull();
  });
});
