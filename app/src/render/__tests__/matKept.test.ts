/** The mat is worked out once and then copied or moved (NFR-190): when its program runs, and where the kept picture lies. */
import { describe, expect, it } from 'vitest';
import type { GLKit } from '../glkit';
import { KEPT_STRETCH, keptMap, MARGIN, MatKept, matExact, matLook, type MatUniforms } from '../matKept';
import { deskUniforms } from '../shaders/desk';
import { workSurfaceFor } from '../workSurface';

const W = 1200, H = 800;
const uniforms = (o: { zoom?: number; panX?: number; panY?: number; look?: string } = {}): MatUniforms =>
  deskUniforms(workSurfaceFor(148, 210, 'right', o.look ?? 'kraft'), { zoom: o.zoom ?? 1, dpr: 1, panX: o.panX ?? 100, panY: o.panY ?? 50, pxPerMm: 12, vpW: W, vpH: H });

function fake(ready = true) {
  const maps: number[][] = [], alive = new Set<object>();
  const program = { use: () => program, tex: () => program, f: (_: string, ...v: number[]) => (maps.push(v), program) };
  const gl = new Proxy({}, { get: (_, k) => (/^[A-Z_0-9]+$/.test(String(k)) ? 1 : () => undefined) });
  const kit = {
    gl, isReady: () => ready, program: () => program, drawQuad: () => undefined,
    target: (width: number, height: number) => {
      const t = { width, height, textures: [{}], bind: () => undefined, dispose: () => void alive.delete(t) };
      alive.add(t);
      return t;
    },
  } as unknown as GLKit;
  const mat = new MatKept(kit), margins: number[] = [];
  return { mat, maps, margins, alive, put: (u: MatUniforms, at: number) => mat.put(u, W, H, (m) => void margins.push(m), at) };
}

describe('when the program of the mat runs', () => {
  it('once for a card that is worked on in one view, however many pictures', () => {
    const f = fake();
    for (let i = 0; i < 30; i++) f.put(uniforms(), i * 16);
    expect(f.margins).toEqual([0, MARGIN]); // (the first straight onto the screen, the second to keep)
    expect(f.mat.draft).toBe(false);
  });

  it('a pan moves the kept one, a rest draws the exact one', () => {
    const f = fake();
    f.put(uniforms(), 0);
    f.put(uniforms(), 16);
    for (let i = 1; i <= 20; i++) f.put(uniforms({ panX: 100 + 4 * i }), 16 + 16 * i);
    expect(f.mat.drawn).toBe(2);
    expect(f.mat.draft).toBe(true);
    f.put(uniforms({ panX: 180 }), 700);
    expect(f.mat.drawn).toBe(3);
    expect(f.mat.draft).toBe(false);
  });

  it('a single jump of the view is drawn as it will stay', () => {
    const f = fake();
    f.put(uniforms(), 0);
    f.put(uniforms(), 16);
    f.put(uniforms({ panX: 130 }), 5000);
    expect(f.mat.draft).toBe(false);
    expect(f.mat.drawn).toBe(3);
  });

  it('another look, and a look that changes with every picture, goes straight onto the screen', () => {
    const f = fake();
    f.put(uniforms(), 0);
    f.put(uniforms(), 16);
    for (let i = 0; i < 5; i++) f.put({ ...uniforms(), u_lightDir: [0.1 * i, 0, 1] }, 32 + 16 * i);
    expect(f.margins).toEqual([0, MARGIN, 0, 0, 0, 0, 0]);
  });

  it('without its own small program everything is as it was, and one kept picture at most is alive', () => {
    const f = fake(false);
    for (let i = 0; i < 4; i++) f.put(uniforms(), i * 16);
    expect(f.margins).toEqual([0, 0, 0, 0]);
    const g = fake();
    for (let i = 0; i < 40; i++) g.put(uniforms({ panX: 100 + 90 * i }), i * 16);
    expect(g.alive.size).toBe(1);
    g.mat.free();
    expect(g.alive.size).toBe(0);
  });
});

describe('where the kept picture lies', () => {
  const at = { scale: 12, x: 100, y: 50 };
  it('the same view: to the pixel, the margin skipped', () => expect(keptMap(at, at, W, H)).toEqual([MARGIN, MARGIN, 1, 1]));
  it('a pan: by whole pixels, also when the pan is not whole', () => {
    expect(keptMap(at, { ...at, x: 110, y: 43 }, W, H)).toEqual([MARGIN - 10, MARGIN - 7, 1, 1]);
    expect(keptMap(at, { ...at, x: 110.5 }, W, H)![0] % 1).toBe(0);
  });
  it('not further than there is of it', () => {
    expect(keptMap(at, { ...at, x: 100 + MARGIN }, W, H)).not.toBeNull();
    expect(keptMap(at, { ...at, x: 101 + MARGIN }, W, H)).toBeNull();
    expect(keptMap(at, { ...at, y: 49 - MARGIN }, W, H)).toBeNull();
  });
  it('a zoom about a point keeps that point where it is, up to the stretch the card may have', () => {
    const k = 1.05, p = [600, 300], now = { scale: 12 * k, x: p[0] - (p[0] - at.x) * k, y: p[1] - (p[1] - at.y) * k };
    const m = keptMap(at, now, W, H)!;
    expect(m[0] + p[0] * m[2]).toBeCloseTo(p[0] + MARGIN, 9);
    expect(m[1] + (H - p[1]) * m[2]).toBeCloseTo(H - p[1] + MARGIN, 9);
    expect(m[3]).toBe(0);
    expect(keptMap(at, { ...now, scale: 12 * (KEPT_STRETCH + 0.01) }, W, H)).toBeNull();
  });
});

it('tells the look from the view: a pan is another view of the same mat, another table is another mat', () => {
  expect(matLook(uniforms({ panX: 7 }))).toBe(matLook(uniforms()));
  expect(matExact(uniforms({ panX: 7 }))).not.toBe(matExact(uniforms()));
  expect(matLook({ ...uniforms(), u_tableKind: 2 })).not.toBe(matLook(uniforms()));
});
