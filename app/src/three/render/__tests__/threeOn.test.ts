/** What three.js makes on the shared context in its constructor and never frees itself is freed with the 3D renderer. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('three', async (orig) => ({
  ...(await orig<object>()),
  WebGLRenderer: class {
    constructor(o: { context: WebGL2RenderingContext }) {
      o.context.createTexture();
      o.context.createTexture();
      o.context.createFramebuffer();
    }
  },
}));

import { threeOn } from '../ThreeRenderer';

describe('threeOn', () => {
  it('frees exactly what the constructor made, and leaves the context as it was', () => {
    const live = new Set<object>();
    const make = () => {
      const o = {};
      live.add(o);
      return o;
    };
    const drop = (o: object) => void live.delete(o);
    // (the methods come from the prototype, as on a real context)
    class Gl {
      createTexture() {
        return make();
      }
      createFramebuffer() {
        return make();
      }
      deleteTexture(o: object) {
        drop(o);
      }
      deleteFramebuffer(o: object) {
        drop(o);
      }
    }
    const gl = new Gl();
    const mine = gl.createTexture();
    const t = threeOn({} as HTMLCanvasElement, gl as unknown as WebGL2RenderingContext);
    expect(live.size).toBe(4);
    expect(Object.keys(gl)).toEqual([]);
    gl.createTexture(); // later textures are not three's constructor's
    t.free();
    expect(live.size).toBe(2);
    expect(live.has(mine)).toBe(true);
  });
});
