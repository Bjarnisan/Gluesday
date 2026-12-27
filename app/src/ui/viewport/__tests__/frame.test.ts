/** Selection frames, snapping boxes and hit tests of stretched (Transform.aspect) layers, with a real build (node). */
import { beforeAll, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { ShapeLayer, Vec2 } from '../../../model/types';

const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('frames of stretched layers', () => {
  beforeAll(() => {
    const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
    if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  });

  it('the frame is the built box through the layer matrix: width x scale * aspect, height x scale (over the build scale)', async () => {
    const { engine, layerMatrix } = await import('../../../engine/Engine');
    const { layerFrame, layerLocal, layerWorldBox } = await import('../geometry');
    const { buildScaleFor } = await import('../../../build/builder');
    engine.builder.setWorkers(false);
    const p = createProject({ dpi: 60 });
    const shape: ShapeLayer = createShapeLayer(p, 'rect');
    // (the wobble of the cut comes from these: the same piece every time)
    shape.id = 'frame';
    shape.seed = 7;
    shape.transform = { ...shape.transform, x: 400, y: 300, rotation: 0 };
    p.layers = [shape];

    // no aspect: the old frame
    await engine.builder.ensure(p, shape);
    const f0 = layerFrame(p, shape)!;
    const w0 = dist(f0.corners[0], f0.corners[1]);
    const h0 = dist(f0.corners[1], f0.corners[2]);
    const natural = layerLocal(p, shape)!;
    expect(w0).toBeCloseTo((natural.box.x1 - natural.box.x0) * shape.transform.scale, 3);
    expect(h0).toBeCloseTo((natural.box.y1 - natural.box.y0) * shape.transform.scale, 3);

    // stretched 3x horizontally: built at 3x, drawn x * 1 and y * 1/3
    const wide: ShapeLayer = { ...shape, transform: { ...shape.transform, aspect: 3 } };
    const built = (await engine.builder.ensure(p, wide))!;
    expect(built.buildScale).toBe(buildScaleFor(wide));
    expect(built.buildScale).toBeCloseTo(3, 0);
    const f1 = layerFrame(p, wide)!;
    const w1 = dist(f1.corners[0], f1.corners[1]);
    const h1 = dist(f1.corners[1], f1.corners[2]);
    const loc = layerLocal(p, wide)!;
    const kx = (wide.transform.scale * 3) / built.buildScale;
    const ky = wide.transform.scale / built.buildScale;
    expect(w1).toBeCloseTo((loc.box.x1 - loc.box.x0) * kx, 3);
    expect(h1).toBeCloseTo((loc.box.y1 - loc.box.y0) * ky, 3);
    // a rectangle (right angles), the same centre and rotation
    const e0: Vec2 = [f1.corners[1][0] - f1.corners[0][0], f1.corners[1][1] - f1.corners[0][1]];
    const e1: Vec2 = [f1.corners[2][0] - f1.corners[1][0], f1.corners[2][1] - f1.corners[1][1]];
    expect((e0[0] * e1[0] + e0[1] * e1[1]) / (Math.hypot(...e0) * Math.hypot(...e1))).toBeCloseTo(0, 5);
    expect(f1.rotation).toBe(wide.transform.rotation);
    // the width is about 3x as wide (the cut margin is physical mm, so a little less), the height is still the old height
    expect(w1 / w0).toBeGreaterThan(2.4);
    expect(w1 / w0).toBeLessThanOrEqual(3.05); // the cut edge jitter depends on the (random) layer id: a little over 3 happens
    expect(Math.abs(h1 - h0) / h0).toBeLessThan(0.1);

    // snapping box of an unrotated layer = its frame's box
    const wb = layerWorldBox(p, wide)!;
    expect(wb.x1 - wb.x0).toBeCloseTo(w1, 3);
    expect(wb.y1 - wb.y0).toBeCloseTo(h1, 3);

    // turned: the box of the cut outline lies inside the box of the turned frame and around the centre
    const turned: ShapeLayer = { ...wide, transform: { ...wide.transform, rotation: 0.6 } };
    const tb = layerWorldBox(p, turned)!;
    const tf = layerFrame(p, turned)!;
    const xs = tf.corners.map((c) => c[0]);
    const ys = tf.corners.map((c) => c[1]);
    expect(tb.x0).toBeGreaterThanOrEqual(Math.min(...xs) - 1e-6);
    expect(tb.x1).toBeLessThanOrEqual(Math.max(...xs) + 1e-6);
    expect(tb.y0).toBeGreaterThanOrEqual(Math.min(...ys) - 1e-6);
    expect(tb.y1).toBeLessThanOrEqual(Math.max(...ys) + 1e-6);
    // (the cut outline's random wobble moves its box centre by a pixel or so from run to run, so the check is 3 px, not 0.5)
    expect(Math.abs((tb.x0 + tb.x1) / 2 - turned.transform.x)).toBeLessThan(3);

    // hit testing uses the stretched matrix: a point 2.5 x the old half width to the side hits, 2.5 x the half height up does not
    p.layers = [wide];
    engine.setProject(p);
    const m = layerMatrix(wide, built);
    const centre = [m[6], m[7]];
    expect(engine.hitTest(centre[0] + w0 * 1.2, centre[1])).toBe(wide.id);
    expect(engine.hitTest(centre[0] + w0 * 1.2, centre[1] + h0 * 0.8)).toBeNull();
  });
});

