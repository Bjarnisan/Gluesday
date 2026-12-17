/** Tape / glue layer geometry: hit testing, outlines and bounds (pure helpers + Engine, node). */
import { beforeAll, describe, expect, it } from 'vitest';
import { glueLocalBox, glueStrokeDistance, hitGlueStrokes, strokeOutline, tapeLocalBox } from '../layerGeometry';
import type { GlueStroke, Vec2 } from '../../model/types';

const K = 300 / 25.4; // px per mm at 300 dpi

describe('tapeLocalBox', () => {
  it('is lengthMm x widthMm around the origin, independent of the layer scale', () => {
    const b = tapeLocalBox({ lengthMm: 40, widthMm: 19 }, K);
    expect(b.x1 - b.x0).toBeCloseTo(40 * K, 6);
    expect(b.y1 - b.y0).toBeCloseTo(19 * K, 6);
    expect(b.x0).toBeCloseTo(-b.x1, 9);
    expect(b.y0).toBeCloseTo(-b.y1, 9);
  });
});

describe('glue strokes', () => {
  const strokes: GlueStroke[] = [
    { points: [[0, 0], [100, 0], [100, 100]], widthMm: 4 },
    { points: [[500, 500]], widthMm: 2 },
  ];
  const hw = (4 * K) / 2;

  it('measures the distance to the nearest stroke edge', () => {
    expect(glueStrokeDistance(strokes, 50, 0, K)).toBeCloseTo(-hw, 6);
    expect(glueStrokeDistance(strokes, 50, hw + 10, K)).toBeCloseTo(10, 6);
    // a corner of the polyline
    expect(glueStrokeDistance(strokes, 100 + 30, -40, K)).toBeCloseTo(50 - hw, 6);
    // single-point stroke = dot
    expect(glueStrokeDistance(strokes, 500, 500 + 20, K)).toBeCloseTo(20 - K, 6);
    expect(glueStrokeDistance([], 0, 0, K)).toBe(Infinity);
  });

  it('hits within half the width + the tolerance', () => {
    expect(hitGlueStrokes(strokes, 50, 0, K)).toBe(true);
    expect(hitGlueStrokes(strokes, 50, hw + 0.9 * K, K, 1)).toBe(true);
    expect(hitGlueStrokes(strokes, 50, hw + 1.1 * K, K, 1)).toBe(false);
    expect(hitGlueStrokes(strokes, 50, hw + 1.1 * K, K, 2)).toBe(true);
    expect(hitGlueStrokes(strokes, 300, 300, K)).toBe(false);
    expect(hitGlueStrokes([], 0, 0, K)).toBe(false);
  });

  it('boxes include the stroke width', () => {
    const b = glueLocalBox(strokes, K)!;
    expect(b.x0).toBeCloseTo(-hw, 6);
    expect(b.y0).toBeCloseTo(-hw, 6);
    expect(b.x1).toBeCloseTo(500 + K, 6);
    expect(b.y1).toBeCloseTo(500 + K, 6);
    expect(glueLocalBox([], K)).toBeNull();
  });

  it('outlines a stroke at half its width, closed around the centre line', () => {
    const pts: Vec2[] = [[0, 0], [100, 0], [100, 100], [100, 100]];
    const ring = strokeOutline(pts, 10);
    expect(ring.length).toBeGreaterThan(8);
    // every outline vertex is ~hw from the centre line
    for (const [x, y] of ring) {
      const d = glueStrokeDistance([{ points: pts, widthMm: 0 }], x, y, K);
      expect(d).toBeGreaterThan(10 * 0.7);
      expect(d).toBeLessThan(10 * 1.45);
    }
    // the centre line is inside (even-odd)
    const inside = (px: number, py: number) => {
      let c = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    expect(inside(50, 0)).toBe(true);
    expect(inside(100, 50)).toBe(true);
    expect(inside(50, 50)).toBe(false);
    const dot = strokeOutline([[5, 5]], 3);
    for (const [x, y] of dot) expect(Math.hypot(x - 5, y - 5)).toBeCloseTo(3, 9);
    expect(strokeOutline([], 3)).toEqual([]);
  });
});

describe('Engine hit testing of tape and glue layers', () => {
  beforeAll(() => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  });

  it('uses the full layer matrix (incl. scale) for hits, outlines and bounds', async () => {
    const { Engine } = await import('../Engine');
    const { createProject, createTapeLayer, createGlueLayer } = await import('../../model/factory');
    const p = createProject({ dpi: 300 });
    const k = 300 / 25.4;
    const tape = createTapeLayer(p, 600, 800, 0);
    tape.transform = { ...tape.transform, scale: 2, rotation: Math.PI / 2 };
    const glue = createGlueLayer(p);
    glue.strokes = [{ points: [[100, 100], [300, 100]], widthMm: 4 }];
    glue.transform = { x: 1000, y: 1500, rotation: 0, scale: 1.5, flipX: false };
    p.layers = [tape, glue];
    const e = new Engine();
    e.setProject(p);

    // tape: 40 x 19 mm at scale 2, rotated 90 deg -> 38 mm wide (x) and 80 mm tall (y) around (600, 800)
    const halfLong = 40 * k; // (40 mm * 2) / 2
    expect(e.hitTest(600, 800 + halfLong * 0.95)).toBe(tape.id);
    expect(e.hitTest(600, 800 + halfLong * 1.05)).toBeNull();
    expect(e.hitTest(600 + 19 * k * 0.95, 800)).toBe(tape.id);
    expect(e.hitTest(600 + 19 * k * 1.05, 800)).toBeNull();
    const tb = e.layerBounds(tape.id)!;
    expect(tb.y1 - tb.y0).toBeCloseTo(80 * k, 3);
    expect(tb.x1 - tb.x0).toBeCloseTo(38 * k, 3);
    const [tring] = e.outlines(tape.id);
    expect(tring).toHaveLength(4);
    for (const [x, y] of tring) {
      expect(x).toBeGreaterThanOrEqual(tb.x0 - 1e-6);
      expect(x).toBeLessThanOrEqual(tb.x1 + 1e-6);
      expect(y).toBeGreaterThanOrEqual(tb.y0 - 1e-6);
      expect(y).toBeLessThanOrEqual(tb.y1 + 1e-6);
    }

    // glue: stroke from (100,100) to (300,100) local, scale 1.5 -> world (1150,1650)..(1450,1650), half width 3 mm
    const hwWorld = 4 * 1.5 * k / 2;
    expect(e.hitTest(1300, 1650)).toBe(glue.id);
    expect(e.hitTest(1300, 1650 + hwWorld + 0.8 * k)).toBe(glue.id); // within + 1 mm
    expect(e.hitTest(1300, 1650 + hwWorld + 1.3 * k)).toBeNull();
    expect(e.hitTest(1300, 1500)).toBeNull();
    const gb = e.layerBounds(glue.id)!;
    expect(gb.x0).toBeCloseTo(1150 - hwWorld, 3);
    expect(gb.x1).toBeCloseTo(1450 + hwWorld, 3);
    const rings = e.outlines(glue.id);
    expect(rings).toHaveLength(1);
    for (const [x, y] of rings[0]) {
      expect(x).toBeGreaterThan(gb.x0 - 1);
      expect(x).toBeLessThan(gb.x1 + 1);
      expect(y).toBeGreaterThan(gb.y0 - 1);
      expect(y).toBeLessThan(gb.y1 + 1);
    }

    // hidden / locked layers are skipped
    p.layers = [{ ...tape, locked: true }, glue];
    e.setProject({ ...p });
    expect(e.hitTest(600, 800)).toBeNull();
    expect(e.hitTest(600, 800, { includeLocked: true })).toBe(tape.id);
  });
});
