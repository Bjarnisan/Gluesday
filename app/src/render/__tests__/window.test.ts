import { describe, expect, it } from 'vitest';
import { besides, throughWindow } from '../window';

type Box = [number, number, number, number];
const has = (b: Box, x: number, y: number) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3];

describe('what is left of a box', () => {
  it('is every pixel outside the holes, once', () => {
    const box: Box = [2, 3, 30, 20], holes: Box[] = [[0, 0, 5, 5], [10, 8, 14, 12], [12, 10, 40, 16]], left = besides(box, holes);
    for (let y = 0; y < 25; y++) for (let x = 0; x < 42; x++) expect(left.filter((b) => has(b, x, y))).toHaveLength(has(box, x, y) && !holes.some((h) => has(h, x, y)) ? 1 : 0);
    expect(besides(box, [box])).toEqual([]);
    expect(besides(box, [])).toEqual([box]);
  });
});

describe('through a window', () => {
  const fake = () => {
    const now = { on: false, box: [0, 0, 0, 0], view: [0, 0, 0, 0], blend: false };
    class GL {
      SCISSOR_TEST = 1;
      BLEND = 2;
      enable(c: number) { if (c === 1) now.on = true; else now.blend = true; }
      disable(c: number) { if (c === 1) now.on = false; else now.blend = false; }
      isEnabled(c: number) { return c === 1 ? now.on : now.blend; }
      scissor(...b: number[]) { now.box = b; }
      viewport(...b: number[]) { now.view = b; }
    }
    return { gl: new GL() as unknown as WebGL2RenderingContext, now };
  };
  it('cuts what goes into the picture, together with the scissor of a pass, and leaves other targets alone', () => {
    const { gl, now } = fake();
    const got = throughWindow(gl, [10, 20, 60, 80], 200, 100, () => {
      expect([now.on, now.box]).toEqual([true, [10, 20, 50, 60]]);
      expect(gl.isEnabled(gl.SCISSOR_TEST)).toBe(false);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, 30, 200);
      expect(gl.isEnabled(gl.SCISSOR_TEST)).toBe(true);
      expect(now.box).toEqual([10, 20, 20, 60]);
      gl.scissor(100, 0, 30, 200);
      expect(now.box[2]).toBe(0);
      gl.disable(gl.SCISSOR_TEST);
      expect([now.on, now.box]).toEqual([true, [10, 20, 50, 60]]);
      gl.viewport(0, 0, 64, 64);
      expect(now.on).toBe(false);
      gl.enable(gl.SCISSOR_TEST);
      expect([now.on, now.box]).toEqual([true, [100, 0, 30, 200]]);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, 200, 100);
      expect(now.on).toBe(true);
      gl.enable(gl.BLEND);
      return now.blend;
    });
    expect(got).toBe(true);
    expect(now.on).toBe(false);
    expect(Object.keys(gl).sort()).toEqual(['BLEND', 'SCISSOR_TEST']);
  });
  it('gives the context back when a pass fails', () => {
    const { gl, now } = fake();
    expect(() => throughWindow(gl, [0, 0, 1, 1], 9, 9, () => { throw new Error('x'); })).toThrow('x');
    expect([now.on, Object.keys(gl).length]).toEqual([false, 2]);
  });
});
