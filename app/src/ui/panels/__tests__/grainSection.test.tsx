/**
 * The Grain section (CUT-107): level "all", a toggle plus a Grain angle slider (-90..90 deg, typed), writing layer.grainAngle
 * (radians) in one undo step; off removes the key (the layer is byte-identical to one without it).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear() },
    configurable: true,
    writable: true,
  });
});

vi.mock('../../../engine/Engine', () => ({
  effectiveElevationMm: () => 0.15,
  engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {}, prefetchCapturePrograms: () => () => {} },
}));
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { LevelOverride } from '../../level/useInterfaceLevel';
import type { InterfaceLevel } from '../../level/levels';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Layer } from '../../../model/types';
import { GrainSection, grainDegOf, setGrainAngle } from '../GrainSection';
import { cloneLayer } from '../layerOps';

const st = () => useStore.getState();
const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const at = (level: InterfaceLevel, el: ReactElement) => unescape(renderToStaticMarkup(<LevelOverride level={level}>{el}</LevelOverride>));
const shape = (): Layer => st().project.layers.find((l) => l.kind === 'shape') as Layer;

beforeEach(() => {
  const p = createProject();
  p.layers.push(createShapeLayer(p, 'star'));
  st().setProject(p, { resetHistory: true });
});

describe('Grain section', () => {
  it('is hidden at Simple; at All it offers the toggle and no slider until it is on', () => {
    expect(at('simple', <GrainSection layers={[shape()]} />)).not.toContain('Set the grain by hand');
    const all = at('all', <GrainSection layers={[shape()]} />);
    expect(all).toContain('Set the grain by hand');
    expect(all).not.toContain('Grain angle');
  });

  it('turning it on writes 0 rad; the slider shows -90..90 and the degrees; one undo step each', () => {
    setGrainAngle([shape().id], 0, 'Set grain');
    expect(shape().grainAngle).toBe(0);
    setGrainAngle([shape().id], 90, 'Grain angle', 'grain-angle');
    expect(Math.abs(shape().grainAngle!)).toBeCloseTo(Math.PI / 2, 9);
    expect(grainDegOf(shape())).toBe(90);
    const all = at('all', <GrainSection layers={[shape()]} />);
    expect(all).toContain('Grain angle');
    expect(all).toMatch(/min="-90"[^>]*max="90"|max="90"[^>]*min="-90"/);
    expect(all).toContain('90°');
    expect(st().past.at(-1)?.label).toBe('Grain angle');
    st().undo();
    expect(shape().grainAngle).toBe(0);
  });

  it('a quarter-turned copy shows 90 degrees; turning it off removes the key', () => {
    const p = st().project;
    const c = { ...shape(), grainAngle: Math.PI / 2 } as Layer;
    expect(grainDegOf(c)).toBe(90);
    const before = JSON.stringify(shape());
    setGrainAngle([shape().id], 30, 'Set grain');
    setGrainAngle([shape().id], undefined, 'Reset grain');
    expect('grainAngle' in shape()).toBe(false);
    expect(JSON.stringify(shape())).toBe(before);
    expect(cloneLayer(p, shape(), 4, 'exact').grainAngle).toBeUndefined();
  });
});
