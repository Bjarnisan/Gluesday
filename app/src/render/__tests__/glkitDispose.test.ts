/** Leaving a render mode (GLKit.dispose): every GL object goes, and programs still compiling are dropped without an error. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLKit } from '../glkit';

/** A fake context that counts live objects. Programs never finish compiling. */
function fakeGl() {
  const live = new Set<object>();
  const make = () => {
    const o = {};
    live.add(o);
    return o;
  };
  const drop = (o: object) => void live.delete(o);
  const gl = {
    getExtension: (n: string) => (n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 1 } : {}),
    createVertexArray: make,
    deleteVertexArray: drop,
    createBuffer: make,
    deleteBuffer: drop,
    createShader: make,
    deleteShader: drop,
    createProgram: make,
    deleteProgram: drop,
    bindVertexArray() {},
    bindBuffer() {},
    bufferData() {},
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    shaderSource() {},
    compileShader() {},
    attachShader() {},
    bindAttribLocation() {},
    validateProgram() {},
    linkProgram() {},
    fenceSync: make,
    deleteSync: drop,
    getSyncParameter: () => 0,
    flush() {},
    getProgramParameter: () => false,
    isContextLost: () => false,
  };
  return { gl: gl as unknown as WebGL2RenderingContext, live };
}

describe('GLKit.dispose', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('frees everything, the quad buffer included', () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    void kit.programAsync('a', 'vs', 'fs');
    kit.dispose();
    expect(f.live.size).toBe(0);
  });

  it('frees the mark behind the programs too', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    void kit.programAsync('a', 'vs', 'fs');
    await vi.advanceTimersByTimeAsync(50);
    kit.dispose();
    await vi.advanceTimersByTimeAsync(50);
    expect(f.live.size).toBe(0);
  });

  it('a compile in flight is dropped silently: neither resolved nor rejected', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const seen = vi.fn();
    kit.programAsync('a', 'vs', 'fs').then(seen, seen);
    kit.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    expect(seen).not.toHaveBeenCalled();
    expect(kit.pendingCount).toBe(0);
  });

  it('a disposed kit compiles nothing for a late asker (a timer of the dropped renderer)', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    kit.dispose();
    const seen = vi.fn();
    kit.programAsync('late', 'vs', 'fs').then(seen, seen);
    await vi.advanceTimersByTimeAsync(100);
    expect(f.live.size).toBe(0);
    expect(seen).not.toHaveBeenCalled();
  });

  it('a compile replaced while the kit lives still rejects', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const old = kit.programAsync('a', 'vs', 'fs');
    void kit.programAsync('a', 'vs', 'fs2');
    await expect(old).rejects.toThrow(/replaced/);
  });
});
