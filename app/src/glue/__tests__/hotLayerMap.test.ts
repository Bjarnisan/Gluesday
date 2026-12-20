import { describe, it, expect } from 'vitest';
import { buildHotLayerMap, buildStrokeMap } from '../strokes';

describe('buildHotLayerMap', () => {
  const a = { points: [[100, 300], [400, 300]] as [number, number][], widthMm: 4 };
  const b = { points: [[250, 150], [250, 450]] as [number, number][], widthMm: 4 };
  it('puts every bead of a layer in one map, covering both', () => {
    const one = buildHotLayerMap([a, b], 10, 5)!;
    const sa = buildStrokeMap('hot-glue', a, 10, 1, 0.5)!;
    expect(one).toBeTruthy();
    expect(one.w).toBeGreaterThanOrEqual(sa.w * 0.8);
    expect(one.h).toBeGreaterThan(sa.h * 1.5);
  });
  it('is deterministic and empty for no strokes', () => {
    const x = buildHotLayerMap([a, b], 10, 5)!, y = buildHotLayerMap([a, b], 10, 5)!;
    expect(Array.from(x.data.slice(0, 4000))).toEqual(Array.from(y.data.slice(0, 4000)));
    expect(buildHotLayerMap([], 10, 5)).toBeNull();
  });
});