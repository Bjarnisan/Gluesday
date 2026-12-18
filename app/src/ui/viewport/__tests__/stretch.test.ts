/** Edge-handle stretch maths: opposite edge stays, Shift / Alt, limits, tapes, several pieces, readout (pure, node). */
import { describe, expect, it } from 'vitest';
import { ASPECT_MAX, ASPECT_MIN, SCALE_MAX, SCALE_MIN } from '../../../engine/layerGeometry';
import type { Vec2 } from '../../../model/types';
import {
  EDGE_MIN_SCREEN_PX,
  edgeCursor,
  edgeGeometry,
  edgeHandles,
  edgeTravel,
  formatSizeMm,
  stretchMulti,
  stretchSingle,
  tidyAspect,
  type EdgeIndex,
  type MultiLayer,
  type StretchBase,
  type StretchResult,
} from '../stretch';

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const BOX: Box = { x0: -100, y0: -50, x1: 100, y1: 50 }; // 200 x 100 local px

/** Mirror of engine/layerMatrix: world = origin + R(rotation) * diag(+-scale * aspect, scale) * local. */
function world(t: StretchBase & { flipX?: boolean }, u: Vec2): Vec2 {
  const sx = t.scale * t.aspect * (t.flipX ? -1 : 1);
  const sy = t.scale;
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  const lx = u[0] * sx;
  const ly = u[1] * sy;
  return [t.x + lx * c - ly * s, t.y + lx * s + ly * c];
}
/** TL, TR, BR, BL corners of the local box in world px (the order of ui/viewport/geometry.ts layerFrame). */
function corners(t: StretchBase & { flipX?: boolean }, b: Box = BOX): Vec2[] {
  return [world(t, [b.x0, b.y0]), world(t, [b.x1, b.y0]), world(t, [b.x1, b.y1]), world(t, [b.x0, b.y1])];
}
const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Midpoint of local edge i of the box after the transform. */
const edgeMid = (t: StretchBase & { flipX?: boolean }, i: number, b: Box = BOX) => {
  const c = corners(t, b);
  return mid(c[i], c[(i + 1) % 4]);
};
const sizeOf = (t: StretchBase & { flipX?: boolean }, b: Box = BOX): [number, number] => {
  const c = corners(t, b);
  return [dist(c[0], c[1]), dist(c[1], c[2])];
};
const apply = (base: StretchBase, r: StretchResult): StretchBase => ({ ...base, x: r.x, y: r.y, scale: r.scale, aspect: r.aspect ?? 1 });
const near = (a: Vec2, b: Vec2, digits = 6) => {
  expect(a[0]).toBeCloseTo(b[0], digits);
  expect(a[1]).toBeCloseTo(b[1], digits);
};
const NONE = { shift: false, alt: false };
const base0: StretchBase = { x: 500, y: 400, rotation: 0, scale: 1, aspect: 1 };

function drag(base: StretchBase & { flipX?: boolean }, edge: EdgeIndex, d: number, o = NONE, tape?: { lengthMm: number; widthMm: number }) {
  const g = edgeGeometry(corners(base), edge)!;
  return { g, r: stretchSingle(base, g, d, o, tape) };
}

describe('edge geometry', () => {
  it('finds the outward normal, midpoints and sizes of every edge', () => {
    const c = corners(base0);
    const want: [number, Vec2][] = [
      [0, [0, -1]],
      [1, [1, 0]],
      [2, [0, 1]],
      [3, [-1, 0]],
    ];
    for (const [i, n] of want) {
      const g = edgeGeometry(c, i as EdgeIndex)!;
      near(g.n, n, 9);
      near(g.mid, edgeMid(base0, i), 9);
      near(g.opp, edgeMid(base0, (i + 2) % 4), 9);
      near(g.center, [500, 400], 9);
      expect(g.w).toBeCloseTo(200, 9);
      expect(g.h).toBeCloseTo(100, 9);
      expect(g.size).toBeCloseTo(i % 2 ? 200 : 100, 9);
      expect(g.axis).toBe(i % 2 ? 'x' : 'y');
    }
  });

  it('turns with the frame and measures the pointer travel along the normal', () => {
    const t = { ...base0, rotation: Math.PI / 6 };
    const g = edgeGeometry(corners(t), 1)!;
    near(g.n, [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)], 9);
    // 30 px along the normal plus 20 px sideways = 30 px of travel
    const along = 30;
    const p: Vec2 = [g.mid[0] + g.n[0] * along - g.n[1] * 20, g.mid[1] + g.n[1] * along + g.n[0] * 20];
    expect(edgeTravel(g, g.mid, p)).toBeCloseTo(30, 9);
  });

  it('gives nothing for a collapsed frame', () => {
    expect(edgeGeometry([[1, 1], [1, 1], [1, 1], [1, 1]], 0)).toBeNull();
    expect(edgeGeometry([[0, 0], [1, 0]], 0)).toBeNull();
  });
});

describe('stretching one piece by an edge', () => {
  it('right edge: only the width grows, the left edge does not move (unrotated)', () => {
    const { r } = drag(base0, 1, 100);
    const t = apply(base0, r);
    expect(r.scale).toBe(1);
    expect(r.aspect).toBeCloseTo(1.5, 12);
    const [w, h] = sizeOf(t);
    expect(w).toBeCloseTo(300, 9);
    expect(h).toBeCloseTo(100, 9);
    near(edgeMid(t, 3), edgeMid(base0, 3), 9); // left edge fixed
    near(edgeMid(t, 1), [base0.x + 100 + 100, base0.y], 9); // right edge followed the pointer
    expect(r.rx).toBeCloseTo(1.5, 12);
    expect(r.ry).toBe(1);
    expect(r.wPx).toBeCloseTo(300, 9);
    expect(r.hPx).toBeCloseTo(100, 9);
  });

  it('left edge: the right edge stays; dragging inward shrinks', () => {
    const grow = apply(base0, drag(base0, 3, 60).r);
    expect(sizeOf(grow)[0]).toBeCloseTo(260, 9);
    near(edgeMid(grow, 1), edgeMid(base0, 1), 9);
    const shrink = apply(base0, drag(base0, 3, -80).r);
    expect(sizeOf(shrink)[0]).toBeCloseTo(120, 9);
    near(edgeMid(shrink, 1), edgeMid(base0, 1), 9);
  });

  it('top / bottom edge: height changes through scale, aspect keeps the width, the opposite edge stays', () => {
    const top = drag(base0, 0, 40);
    const t = apply(base0, top.r);
    expect(top.r.scale).toBeCloseTo(1.4, 12);
    expect(top.r.aspect).toBeCloseTo(1 / 1.4, 12);
    expect(top.r.scale * (top.r.aspect ?? 1)).toBeCloseTo(1, 12); // the horizontal factor is untouched
    const [w, h] = sizeOf(t);
    expect(w).toBeCloseTo(200, 9);
    expect(h).toBeCloseTo(140, 9);
    near(edgeMid(t, 2), edgeMid(base0, 2), 9); // bottom edge fixed
    near(edgeMid(t, 0), [500, 400 - 50 - 40], 9);
    const bottom = apply(base0, drag(base0, 2, 25).r);
    near(edgeMid(bottom, 0), edgeMid(base0, 0), 9);
    expect(sizeOf(bottom)[1]).toBeCloseTo(125, 9);
  });

  it('works for a layer that already has a stretch, and returns to "no aspect" at exactly 1', () => {
    const b: StretchBase = { ...base0, scale: 2, aspect: 0.5 };
    const { r } = drag(b, 1, 100);
    const t = apply(b, r);
    expect(t.scale).toBe(2);
    expect(sizeOf(t)[0]).toBeCloseTo(sizeOf(b)[0] + 100, 9);
    expect(sizeOf(t)[1]).toBeCloseTo(sizeOf(b)[1], 9);
    // dragging it to the same width as its height gives aspect 1 -> the field is removed
    const g = edgeGeometry(corners(b), 1)!;
    const back = stretchSingle(b, g, g.w, NONE);
    expect(back.aspect).toBeUndefined();
    expect(tidyAspect(1)).toBeUndefined();
    expect(tidyAspect(1 + 1e-12)).toBeUndefined();
    expect(tidyAspect(1.01)).toBe(1.01);
  });

  it('a layer turned by 30 degrees: the opposite edge stays and only the dragged size changes', () => {
    for (const edge of [0, 1, 2, 3] as EdgeIndex[]) {
      const b: StretchBase = { x: 800, y: 300, rotation: Math.PI / 6, scale: 1.2, aspect: 0.8 };
      const g = edgeGeometry(corners(b), edge)!;
      const d = 37;
      const r = stretchSingle(b, g, d, NONE);
      const t = apply(b, r);
      near(edgeMid(t, (edge + 2) % 4), edgeMid(b, (edge + 2) % 4), 7);
      const [w0, h0] = sizeOf(b);
      const [w1, h1] = sizeOf(t);
      if (edge % 2) {
        expect(w1).toBeCloseTo(w0 + d, 7);
        expect(h1).toBeCloseTo(h0, 7);
      } else {
        expect(h1).toBeCloseTo(h0 + d, 7);
        expect(w1).toBeCloseTo(w0, 7);
      }
      // the dragged edge sits d further out along its normal
      const m0 = edgeMid(b, edge);
      const m1 = edgeMid(t, edge);
      near(m1, [m0[0] + g.n[0] * d, m0[1] + g.n[1] * d], 7);
    }
  });

  it('a mirrored (flipX) layer behaves the same, the frame edges are the layer\'s own', () => {
    const b = { x: 300, y: 700, rotation: -0.4, scale: 1, aspect: 1.3, flipX: true };
    for (const edge of [0, 1, 2, 3] as EdgeIndex[]) {
      const g = edgeGeometry(corners(b), edge)!;
      const r = stretchSingle(b, g, 50, NONE);
      const t = { ...b, ...apply(b, r) };
      near(edgeMid(t, (edge + 2) % 4), edgeMid(b, (edge + 2) % 4), 7);
      const [w0, h0] = sizeOf(b);
      const [w1, h1] = sizeOf(t);
      expect(w1 - w0).toBeCloseTo(edge % 2 ? 50 : 0, 7);
      expect(h1 - h0).toBeCloseTo(edge % 2 ? 0 : 50, 7);
    }
  });

  it('Shift keeps the proportions: both sizes scale by the factor, anchored at the opposite edge midpoint', () => {
    const b: StretchBase = { x: 640, y: 360, rotation: 0.7, scale: 1, aspect: 1.5 };
    for (const edge of [0, 1, 2, 3] as EdgeIndex[]) {
      const g = edgeGeometry(corners(b), edge)!;
      const r = stretchSingle(b, g, 0.25 * g.size, { shift: true, alt: false });
      const t = apply(b, r);
      expect(r.aspect).toBe(1.5); // exactly unchanged
      expect(r.scale).toBeCloseTo(1.25, 12);
      const [w0, h0] = sizeOf(b);
      const [w1, h1] = sizeOf(t);
      expect(w1 / w0).toBeCloseTo(1.25, 9);
      expect(h1 / h0).toBeCloseTo(1.25, 9);
      near(edgeMid(t, (edge + 2) % 4), edgeMid(b, (edge + 2) % 4), 7);
      expect(r.rx).toBeCloseTo(1.25, 12);
      expect(r.ry).toBeCloseTo(1.25, 12);
    }
  });

  it('Alt stretches about the centre: the dragged edge moves d, the opposite one -d', () => {
    for (const edge of [0, 1, 2, 3] as EdgeIndex[]) {
      const b: StretchBase = { x: 640, y: 360, rotation: 0.3, scale: 1, aspect: 1 };
      const g = edgeGeometry(corners(b), edge)!;
      const r = stretchSingle(b, g, 30, { shift: false, alt: true });
      const t = apply(b, r);
      near(edgeGeometry(corners(t), edge)!.center, g.center, 7);
      const [w0, h0] = sizeOf(b);
      const [w1, h1] = sizeOf(t);
      expect(w1 - w0).toBeCloseTo(edge % 2 ? 60 : 0, 7);
      expect(h1 - h0).toBeCloseTo(edge % 2 ? 0 : 60, 7);
      const m0 = edgeMid(b, edge);
      const m1 = edgeMid(t, edge);
      near(m1, [m0[0] + g.n[0] * 30, m0[1] + g.n[1] * 30], 7);
      const o0 = edgeMid(b, (edge + 2) % 4);
      const o1 = edgeMid(t, (edge + 2) % 4);
      near(o1, [o0[0] - g.n[0] * 30, o0[1] - g.n[1] * 30], 7);
    }
  });

  it('Alt + Shift: uniform about the centre, the dragged edge follows the pointer', () => {
    const g = edgeGeometry(corners(base0), 1)!;
    const r = stretchSingle(base0, g, 20, { shift: true, alt: true });
    const t = apply(base0, r);
    expect(sizeOf(t)[0]).toBeCloseTo(240, 9); // 200 + 2 * 20
    expect(sizeOf(t)[1]).toBeCloseTo(120, 9);
    near([t.x, t.y], [500, 400], 9);
  });

  it('limits: scale 0.02..20, aspect 0.05..20, each axis factor 0.02..20; f = 1 is always allowed', () => {
    // far too wide: the aspect stops at the limit
    const wide = drag(base0, 1, 1e6).r;
    expect(wide.aspect).toBeCloseTo(ASPECT_MAX, 9);
    // dragged far past the opposite edge: the aspect stops at the lower limit
    const thin = drag(base0, 1, -1e6).r;
    expect(thin.aspect).toBeCloseTo(ASPECT_MIN, 9);
    // tall and short
    const tall = drag(base0, 0, 1e6).r;
    expect(tall.scale).toBeCloseTo(SCALE_MAX, 9);
    expect(tall.scale * (tall.aspect ?? 1)).toBeCloseTo(1, 9);
    // (the aspect limit binds first here: scale 0.05 with aspect 20 keeps the width)
    const short = drag(base0, 0, -1e6).r;
    expect(short.scale).toBeCloseTo(1 / ASPECT_MAX, 9);
    expect(short.aspect).toBeCloseTo(ASPECT_MAX, 9);
    // the scale limit binds when the aspect has room
    const flat: StretchBase = { ...base0, aspect: 0.1 };
    const flatter = stretchSingle(flat, edgeGeometry(corners(flat), 0)!, -1e6, NONE);
    expect(flatter.scale).toBeCloseTo(SCALE_MIN, 9);
    expect(flatter.aspect).toBeCloseTo(0.1 / SCALE_MIN, 9);
    // uniform (Shift)
    const big = stretchSingle(base0, edgeGeometry(corners(base0), 1)!, 1e6, { shift: true, alt: false });
    expect(big.scale).toBeCloseTo(SCALE_MAX, 9);
    const small = stretchSingle(base0, edgeGeometry(corners(base0), 1)!, -1e6, { shift: true, alt: false });
    expect(small.scale).toBeCloseTo(SCALE_MIN, 9);
    // the horizontal factor never leaves 0.02..20 either: scale 10, aspect 1.5 can only grow to 20
    const b: StretchBase = { ...base0, scale: 10, aspect: 1.5 };
    const g = edgeGeometry(corners(b), 1)!;
    const r = stretchSingle(b, g, 1e6, NONE);
    expect(r.scale * (r.aspect ?? 1)).toBeLessThanOrEqual(SCALE_MAX + 1e-9);
    // a layer already past a limit can not go further out, but can come back
    const out: StretchBase = { ...base0, scale: 1, aspect: 25 };
    const go = stretchSingle(out, edgeGeometry(corners(out), 1)!, 100, NONE);
    expect(go.aspect).toBe(25);
    const back = stretchSingle(out, edgeGeometry(corners(out), 1)!, -100, NONE);
    expect(back.aspect).toBeLessThan(25);
  });

  it('a zero drag changes nothing', () => {
    for (const edge of [0, 1, 2, 3] as EdgeIndex[]) {
      const b: StretchBase = { x: 640, y: 360, rotation: 0.7, scale: 1.3, aspect: 0.8 };
      const { r } = drag(b, edge, 0);
      expect(r.x).toBeCloseTo(b.x, 9);
      expect(r.y).toBeCloseTo(b.y, 9);
      expect(r.scale).toBeCloseTo(1.3, 12);
      expect(r.aspect).toBeCloseTo(0.8, 12);
    }
  });
});

describe('tape strips', () => {
  const tape = { lengthMm: 40, widthMm: 19 };
  // a 40 x 19 mm strip at 10 px/mm: 400 x 190 px
  const K = 10;
  const tb: Box = { x0: -(40 * K) / 2, y0: -(19 * K) / 2, x1: (40 * K) / 2, y1: (19 * K) / 2 };
  const tcorners = (t: StretchBase, len: number, wid: number) => corners(t, { x0: -(len * K) / 2, y0: -(wid * K) / 2, x1: (len * K) / 2, y1: (wid * K) / 2 });
  const b: StretchBase = { x: 600, y: 500, rotation: 0.5, scale: 1, aspect: 1 };

  it('the end handles change the length, the side handles the width; the opposite end stays fixed', () => {
    const g1 = edgeGeometry(tcorners(b, 40, 19), 1)!;
    const r1 = stretchSingle(b, g1, 100, NONE, tape);
    expect(r1.lengthMm).toBeCloseTo(50, 9);
    expect(r1.widthMm).toBeCloseTo(19, 9);
    const t1 = apply(b, r1);
    const c1 = tcorners(t1, 50, 19);
    near(mid(c1[3], c1[0]), mid(tcorners(b, 40, 19)[3], tcorners(b, 40, 19)[0]), 7); // left end fixed
    const g0 = edgeGeometry(tcorners(b, 40, 19), 0)!;
    const r0 = stretchSingle(b, g0, 38, NONE, tape);
    expect(r0.widthMm).toBeCloseTo(22.8, 9); // 190 px + 38 px = 228 px
    expect(r0.lengthMm).toBeCloseTo(40, 9);
    // a tape keeps scale and aspect
    expect(r0.scale).toBe(1);
    expect(r0.aspect).toBeUndefined();
    void tb;
  });

  it('keeps today\'s minima (3 mm long, 2 mm wide)', () => {
    const g1 = edgeGeometry(tcorners(b, 40, 19), 1)!;
    expect(stretchSingle(b, g1, -1e6, NONE, tape).lengthMm).toBeCloseTo(3, 9);
    const g2 = edgeGeometry(tcorners(b, 40, 19), 2)!;
    expect(stretchSingle(b, g2, -1e6, NONE, tape).widthMm).toBeCloseTo(2, 9);
    const s = stretchSingle(b, g1, -1e6, { shift: true, alt: false }, tape);
    expect(s.lengthMm).toBeGreaterThanOrEqual(3 - 1e-9);
    expect(s.widthMm).toBeGreaterThanOrEqual(2 - 1e-9);
    // the strip stays attached to the fixed end when it hits the minimum
    const r = stretchSingle(b, g1, -1e6, NONE, tape);
    const c = tcorners(apply(b, r), 3, 19);
    near(mid(c[3], c[0]), mid(tcorners(b, 40, 19)[3], tcorners(b, 40, 19)[0]), 7);
  });

  it('Shift scales length and width together, Alt about the middle', () => {
    const g1 = edgeGeometry(tcorners(b, 40, 19), 1)!;
    const s = stretchSingle(b, g1, 100, { shift: true, alt: false }, tape);
    expect(s.lengthMm).toBeCloseTo(50, 9);
    expect(s.widthMm).toBeCloseTo(23.75, 9);
    const a = stretchSingle(b, g1, 100, { shift: false, alt: true }, tape);
    expect(a.lengthMm).toBeCloseTo(60, 9);
    near([a.x, a.y], [b.x, b.y], 9);
  });
});

describe('stretching several pieces', () => {
  // two pieces side by side: union box x 300..700, y 340..460
  const layers: MultiLayer[] = [
    { id: 'a', kind: 'piece', base: { x: 400, y: 400, rotation: 0, scale: 1, aspect: 1 } },
    { id: 'b', kind: 'piece', base: { x: 600, y: 400, rotation: 0, scale: 0.5, aspect: 2 } },
  ];
  const union: Vec2[] = [[300, 340], [700, 340], [700, 460], [300, 460]];

  it('maps every centre about the opposite edge and stretches each piece along the same axis', () => {
    const g = edgeGeometry(union, 1)!;
    const m = stretchMulti(layers, g, 400, NONE); // 400 wide -> 800
    expect(m.kx).toBeCloseTo(2, 12);
    expect(m.ky).toBe(1);
    expect(m.wPx).toBeCloseTo(800, 9);
    expect(m.hPx).toBeCloseTo(120, 9);
    const a = m.layers.get('a')!;
    const b = m.layers.get('b')!;
    near([a.x, a.y], [300 + (400 - 300) * 2, 400], 9);
    near([b.x, b.y], [300 + (600 - 300) * 2, 400], 9);
    expect(a.scale).toBe(1);
    expect(a.aspect).toBeCloseTo(2, 12);
    expect(b.scale).toBe(0.5);
    expect(b.aspect).toBeCloseTo(4, 12);
  });

  it('a layer turned by 90 degrees gets its height factor from the horizontal stretch', () => {
    const turned: MultiLayer[] = [{ id: 'r', kind: 'piece', base: { x: 500, y: 400, rotation: Math.PI / 2, scale: 1, aspect: 1 } }];
    const m = stretchMulti(turned, edgeGeometry(union, 1)!, 400, NONE);
    const r = m.layers.get('r')!;
    expect(r.scale).toBeCloseTo(2, 9); // its own y axis lies along the world x axis
    expect(r.aspect).toBeCloseTo(0.5, 9);
    // the world width of the turned piece doubles: own height (scale) 2, own width (scale * aspect) 1
    expect(r.scale * (r.aspect ?? 1)).toBeCloseTo(1, 9);
  });

  it('a layer turned by 45 degrees: sizes follow the column norms of K R diag(sx, sy), the angle is kept', () => {
    const turned: MultiLayer[] = [{ id: 'r', kind: 'piece', base: { x: 500, y: 400, rotation: Math.PI / 4, scale: 1, aspect: 1 } }];
    const m = stretchMulti(turned, edgeGeometry(union, 1)!, 400, NONE); // kx = 2, ky = 1
    const r = m.layers.get('r')!;
    const n = Math.hypot(2 * Math.cos(Math.PI / 4), Math.sin(Math.PI / 4)); // |K (cos, sin)| = sqrt(2.5)
    expect(r.rx).toBeCloseTo(n, 12);
    expect(r.ry).toBeCloseTo(n, 12); // by symmetry at 45 degrees
    expect(r.scale).toBeCloseTo(n, 12);
    expect(r.aspect).toBeUndefined(); // both own axes grow equally
  });

  it('Shift: uniform, the aspect of every piece is exactly kept', () => {
    const m = stretchMulti(layers, edgeGeometry(union, 0)!, 60, { shift: true, alt: false });
    expect(m.kx).toBeCloseTo(m.ky, 12);
    const a = m.layers.get('a')!;
    const b = m.layers.get('b')!;
    expect(a.aspect).toBeUndefined();
    expect(b.aspect).toBe(2);
    expect(a.scale).toBeCloseTo(m.kx, 12);
    expect(b.scale).toBeCloseTo(0.5 * m.kx, 12);
    // anchored at the bottom edge midpoint (500, 460)
    near([a.x, a.y], [500 + (400 - 500) * m.kx, 460 + (400 - 460) * m.kx], 9);
  });

  it('Alt: about the centre of the union box', () => {
    const m = stretchMulti(layers, edgeGeometry(union, 3)!, 100, { shift: false, alt: true }); // 400 -> 600
    expect(m.kx).toBeCloseTo(1.5, 12);
    near([m.layers.get('a')!.x, m.layers.get('a')!.y], [500 + (400 - 500) * 1.5, 400], 9);
    near([m.layers.get('b')!.x, m.layers.get('b')!.y], [500 + (600 - 500) * 1.5, 400], 9);
  });

  it('tapes scale their length and width by the same norms (with the minima), glue smears only move', () => {
    const mixed: MultiLayer[] = [
      { id: 't', kind: 'tape', base: { x: 400, y: 400, rotation: 0, scale: 1, aspect: 1 }, lengthMm: 40, widthMm: 19 },
      { id: 'u', kind: 'tape', base: { x: 500, y: 400, rotation: Math.PI / 2, scale: 1, aspect: 1 }, lengthMm: 40, widthMm: 19 },
      { id: 'g', kind: 'glue', base: { x: 600, y: 400, rotation: 0, scale: 1, aspect: 1 } },
    ];
    const m = stretchMulti(mixed, edgeGeometry(union, 1)!, 400, NONE); // kx = 2
    const t = m.layers.get('t')!;
    expect(t.lengthMm).toBeCloseTo(80, 9);
    expect(t.widthMm).toBeCloseTo(19, 9);
    const u = m.layers.get('u')!;
    expect(u.lengthMm).toBeCloseTo(40, 9); // lies along the world y axis
    expect(u.widthMm).toBeCloseTo(38, 9);
    const g = m.layers.get('g')!;
    near([g.x, g.y], [300 + 300 * 2, 400], 9);
    expect(g.scale).toBe(1);
    expect(g.aspect).toBeUndefined();
    expect(g.lengthMm).toBeUndefined();
    // tiny: minima
    const tiny = stretchMulti(mixed, edgeGeometry(union, 1)!, -399, NONE);
    expect(tiny.layers.get('t')!.lengthMm).toBe(3);
  });

  it('keeps each layer inside the limits and the whole selection from collapsing', () => {
    const m = stretchMulti(layers, edgeGeometry(union, 1)!, 1e9, NONE);
    for (const l of m.layers.values()) {
      expect(l.aspect ?? 1).toBeLessThanOrEqual(ASPECT_MAX + 1e-9);
      expect(l.scale * (l.aspect ?? 1)).toBeLessThanOrEqual(SCALE_MAX + 1e-9);
    }
    expect(m.kx).toBeLessThanOrEqual(50);
    const s = stretchMulti(layers, edgeGeometry(union, 1)!, -1e9, NONE);
    expect(s.kx).toBeGreaterThanOrEqual(0.02);
    for (const l of s.layers.values()) expect(l.scale).toBeGreaterThanOrEqual(SCALE_MIN);
  });
});

describe('readout', () => {
  it('shows the size in whole mm (one decimal under 10 mm)', () => {
    expect(formatSizeMm(620, 800, 254)).toBe('62 × 80 mm'); // 254 dpi = 10 px per mm
    expect(formatSizeMm(62, 95, 254)).toBe('6.2 × 9.5 mm');
    expect(formatSizeMm(-620, 800, 254)).toBe('62 × 80 mm');
  });

  it('single drag: the readout size is the new frame size', () => {
    const { r } = drag(base0, 1, 100);
    expect(formatSizeMm(r.wPx, r.hPx, 254)).toBe('30 × 10 mm');
  });
});

describe('handles on screen', () => {
  const rect = (x: number, y: number, w: number, h: number): Vec2[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

  it('one chip per side at its midpoint, with the resize cursor of the side', () => {
    const hs = edgeHandles(rect(100, 100, 200, 100));
    expect(hs.map((h) => h.edge)).toEqual([0, 1, 2, 3]);
    expect(hs.map((h) => h.cursor)).toEqual(['ns-resize', 'ew-resize', 'ns-resize', 'ew-resize']);
    expect(hs[0].at).toEqual([200, 100]);
    expect(hs[1].at).toEqual([300, 150]);
    expect(hs[0].angle).toBe(0);
    expect(hs[1].angle).toBe(90);
    expect(hs[0].len).toBe(200);
  });

  it('hides a side shorter than 44 screen px (it would sit on the corner handles)', () => {
    expect(EDGE_MIN_SCREEN_PX).toBe(44);
    // a 200 x 43.9 frame: its short sides are the left and right ones
    expect(edgeHandles(rect(0, 0, 200, 43.9)).map((h) => h.edge)).toEqual([0, 2]);
    expect(edgeHandles(rect(0, 0, 200, 44)).map((h) => h.edge)).toEqual([0, 1, 2, 3]);
    expect(edgeHandles(rect(0, 0, 30, 30))).toEqual([]);
    expect(edgeHandles(rect(0, 0, 30, 100)).map((h) => h.edge)).toEqual([1, 3]);
  });

  it('the cursor follows the turn of the frame (nearest of ew, ns, nesw, nwse)', () => {
    expect(edgeCursor([1, 0])).toBe('ew-resize');
    expect(edgeCursor([-1, 0])).toBe('ew-resize');
    expect(edgeCursor([0, 1])).toBe('ns-resize');
    expect(edgeCursor([0, -1])).toBe('ns-resize');
    expect(edgeCursor([1, 1])).toBe('nwse-resize');
    expect(edgeCursor([-1, -1])).toBe('nwse-resize');
    expect(edgeCursor([-1, 1])).toBe('nesw-resize');
    expect(edgeCursor([1, -1])).toBe('nesw-resize');
    // the right edge of a frame turned by 17 degrees still reads as horizontal, at 57 degrees as diagonal, at 80 as vertical
    expect(edgeCursor([Math.cos(0.3), Math.sin(0.3)])).toBe('ew-resize');
    expect(edgeCursor([Math.cos(1.0), Math.sin(1.0)])).toBe('nwse-resize');
    expect(edgeCursor([Math.cos(1.4), Math.sin(1.4)])).toBe('ns-resize');
    // on a frame turned by 45 degrees the right edge's normal points down-right
    const t = { ...base0, rotation: Math.PI / 4 };
    const hs = edgeHandles(corners(t));
    expect(hs.map((h) => h.cursor)).toEqual(['nesw-resize', 'nwse-resize', 'nesw-resize', 'nwse-resize']);
  });
});
