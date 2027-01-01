/**
 * GLKit async compile / GPU fence logic (fake WebGL2 context) and the renderer's shader rules
 * that keep start-up fast on ANGLE (see shaders/common.ts and piece.ts HEIGHT_FS).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLKit } from '../glkit';
import { PageTurns } from '../pageTurns';
import { RENDER_PROGRAMS, cameraFor } from '../Renderer';
import type { Project } from '../../model/types';

const COMPLETION_STATUS_KHR = 0x91b1;
/** Are the page's first pictures on the screen (screenShown.ts)? Yes, but where a test says otherwise. */
const screen = vi.hoisted(() => ({ shown: true }));
vi.mock('../screenShown', () => ({ screenShown: () => screen.shown }));

/** A fake WebGL2 context: records calls; programs "finish compiling" when the test says so. */
function fakeGl(opts: { parallel?: boolean; failLink?: string; busy?: boolean } = {}) {
  const calls: string[] = [];
  const done = new Set<object>();
  const progName = new Map<object, string>();
  const shaderSrc = new Map<object, string>();
  let fenceSignaled = !opts.busy, log = 'bad link';
  const gl = {
    VERTEX_SHADER: 1,
    FRAGMENT_SHADER: 2,
    LINK_STATUS: 3,
    COMPILE_STATUS: 4,
    SYNC_GPU_COMMANDS_COMPLETE: 5,
    SYNC_STATUS: 6,
    SIGNALED: 7,
    UNSIGNALED: 8,
    ARRAY_BUFFER: 9,
    STATIC_DRAW: 10,
    FLOAT: 11,
    getExtension(name: string) {
      calls.push(`ext:${name}`);
      if (name === 'KHR_parallel_shader_compile') return opts.parallel === false ? null : { COMPLETION_STATUS_KHR };
      return {};
    },
    createVertexArray: () => ({}),
    bindVertexArray() {},
    createBuffer: () => ({}),
    bindBuffer() {},
    bufferData() {},
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    createShader: () => ({}),
    shaderSource(s: object, src: string) {
      shaderSrc.set(s, src);
    },
    compileShader() {
      calls.push('compile');
    },
    createProgram: () => ({}),
    attachShader(p: object, s: object) {
      if (!progName.has(p)) progName.set(p, shaderSrc.get(s) ?? '');
    },
    bindAttribLocation() {},
    linkProgram() {
      calls.push('link');
      log = 'bad link';
    },
    validateProgram() {
      calls.push('validate');
      log = 'not valid';
    },
    getProgramParameter(p: object, pname: number) {
      if (pname === COMPLETION_STATUS_KHR) return done.has(p);
      if (pname === 3) {
        calls.push('LINK_STATUS');
        return !(opts.failLink && progName.get(p) === opts.failLink);
      }
      return null;
    },
    getProgramInfoLog: () => log,
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    deleteShader() {},
    deleteProgram() {
      calls.push('deleteProgram');
    },
    isContextLost: () => false,
    fenceSync: () => ({}),
    flush() {},
    getSyncParameter: () => (fenceSignaled ? 7 : 8),
    deleteSync() {},
  };
  return {
    gl: gl as unknown as WebGL2RenderingContext,
    calls,
    /** Marks every program created so far as compiled (COMPLETION_STATUS_KHR true). */
    finishAll() {
      for (const p of progName.keys()) done.add(p);
    },
    /** Only the programs of these sources (the first shader's). */
    finish(is: (source: string) => boolean) {
      for (const [p, src] of progName) if (is(src)) done.add(p);
    },
    signalFence(on = true) {
      fenceSignaled = on;
    },
  };
}

describe('GLKit', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('requests every extension in the constructor (enabling one later stalls ANGLE compiles)', () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const n = f.calls.filter((c) => c.startsWith('ext:')).length;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(kit.aniso).not.toBeNull();
    kit.programAsync('a', 'vsA', 'fsA');
    expect(f.calls.filter((c) => c.startsWith('ext:')).length).toBe(n);
  });

  it('asks for parallel compiling only after every program of the start is linked, so that the browser keeps them', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const both = [kit.programAsync('a', 'vsA', 'fsA'), kit.programAsync('b', 'vsB', 'fsB')];
    f.finishAll();
    await vi.advanceTimersByTimeAsync(40);
    await Promise.all(both);
    const asked = f.calls.flatMap((c, i) => (c === 'ext:KHR_parallel_shader_compile' ? [i] : []));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toBeGreaterThan(f.calls.lastIndexOf('link'));
    expect(asked[0]).toBeLessThan(f.calls.indexOf('LINK_STATUS'));
  });

  it('asks at the start for what the 3D paper mode asks for later on the same context (NFR-096)', () => {
    const f = fakeGl();
    new GLKit(f.gl);
    expect(f.calls).toContain('ext:EXT_float_blend');
  });

  it('asks nothing about a program before the page\'s first pictures are on the screen', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const gl = f.gl as unknown as { getProgramParameter: (p: object, n: number) => unknown };
    const ask = gl.getProgramParameter.bind(gl);
    let asked = 0;
    gl.getProgramParameter = (p, n) => (asked++, ask(p, n));
    screen.shown = false;
    try {
      const p = kit.programAsync('a', 'vsA', 'fsA');
      await vi.advanceTimersByTimeAsync(100);
      f.finishAll();
      await vi.advanceTimersByTimeAsync(3000);
      expect(asked).toBe(0);
      expect(kit.pendingCount).toBe(1);
      screen.shown = true;
      await vi.advanceTimersByTimeAsync(60);
      expect((await p).name).toBe('a');
      expect(asked).toBeGreaterThan(0);
    } finally {
      screen.shown = true;
    }
  });

  it('programAsync polls completion without blocking and resolves once compiled', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const p = kit.programAsync('a', 'vsA', 'fsA');
    expect(kit.pendingCount).toBe(1);
    expect(kit.isReady('a')).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    // still compiling: LINK_STATUS (which blocks until the link is done) must not have been queried
    expect(f.calls).not.toContain('LINK_STATUS');
    expect(kit.pendingCount).toBe(1);
    f.finishAll();
    await vi.advanceTimersByTimeAsync(20);
    const prog = await p;
    expect(prog.name).toBe('a');
    expect(kit.isReady('a', 'vsA', 'fsA')).toBe(true);
    expect(kit.pendingCount).toBe(0);
    // same sources again: no new compile
    const compiles = f.calls.filter((c) => c === 'compile').length;
    expect(kit.program('a', 'vsA', 'fsA')).toBe(prog);
    expect(await kit.programAsync('a', 'vsA', 'fsA')).toBe(prog);
    expect(f.calls.filter((c) => c === 'compile').length).toBe(compiles);
  });

  it('program() finishes a pending async compile instead of compiling twice', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const p = kit.programAsync('a', 'vsA', 'fsA');
    const compiles = f.calls.filter((c) => c === 'compile').length;
    const sync = kit.program('a', 'vsA', 'fsA');
    expect(f.calls.filter((c) => c === 'compile').length).toBe(compiles);
    expect(await p).toBe(sync);
    expect(kit.pendingCount).toBe(0);
  });

  it('rejects with the link log on failure', async () => {
    const f = fakeGl({ failLink: 'vsBad' });
    const kit = new GLKit(f.gl);
    const p = kit.programAsync('bad', 'vsBad', 'fsBad');
    const ok = kit.programAsync('ok', 'vsOk', 'fsOk');
    f.finishAll();
    await vi.advanceTimersByTimeAsync(40);
    await expect(p).rejects.toThrow(/link bad: bad link/);
    await expect(ok).resolves.toBeTruthy();
    expect(kit.isReady('bad')).toBe(false);
  });

  it('without KHR_parallel_shader_compile finishes as many programs a tick as there is time for: one where an answer takes long', async () => {
    for (const [ms, left] of [[0, 0], [5, 2]] as const) {
      const f = fakeGl({ parallel: false }), gl = f.gl as unknown as { getProgramParameter: (p: object, n: number) => unknown }, ask = gl.getProgramParameter.bind(gl);
      gl.getProgramParameter = (p, n) => ((spent += ms), ask(p, n));
      let spent = 0;
      const now = performance.now.bind(performance), clock = vi.spyOn(performance, 'now').mockImplementation(() => now() + spent);
      const kit = new GLKit(f.gl), all = ['a', 'b', 'c'].map((n) => kit.programAsync(n, `vs${n}`, `fs${n}`));
      await vi.advanceTimersByTimeAsync(17);
      expect([ms, kit.pendingCount]).toEqual([ms, left]);
      await vi.advanceTimersByTimeAsync(60);
      expect(kit.pendingCount).toBe(0);
      await expect(Promise.all(all)).resolves.toHaveLength(3);
      clock.mockRestore();
    }
  });

  it('a changed source replaces the pending compile (the old promise rejects)', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const old = kit.programAsync('a', 'vsA', 'fsA');
    const neu = kit.programAsync('a', 'vsA', 'fsA2');
    await expect(old).rejects.toThrow(/replaced/);
    f.finishAll();
    await vi.advanceTimersByTimeAsync(20);
    expect((await neu).fs).toBe('fsA2');
  });

  it('asks about no program while the graphics process is still busy: the page would wait behind that work', async () => {
    const f = fakeGl({ busy: true });
    const kit = new GLKit(f.gl);
    const a = kit.programAsync('a', 'vsA', 'fsA');
    f.finishAll();
    await vi.advanceTimersByTimeAsync(200);
    expect(f.calls).not.toContain('ext:KHR_parallel_shader_compile');
    expect(kit.pendingCount).toBe(1);
    f.signalFence();
    await vi.advanceTimersByTimeAsync(40);
    expect((await a).name).toBe('a');
  });

  it('a compiled program is made ready by the graphics process before the page asks whether it is linked', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const both = [kit.programAsync('a', 'vsA', 'fsA'), kit.programAsync('b', 'vsB', 'fsB')];
    f.finishAll();
    await vi.advanceTimersByTimeAsync(17);
    expect(f.calls).toContain('validate');
    // that work is not done yet: the question would wait for it, and the page with it
    f.signalFence(false);
    await vi.advanceTimersByTimeAsync(300);
    expect(f.calls).not.toContain('LINK_STATUS');
    f.signalFence();
    await vi.advanceTimersByTimeAsync(20);
    expect((await Promise.all(both)).map((p) => p.name)).toEqual(['a', 'b']);
    expect(f.calls.filter((c) => c === 'validate')).toHaveLength(2);
    expect(f.calls.filter((c) => c === 'link')).toHaveLength(2);
  });

  it('those that come first do not stand in line with the others where each answer takes long', async () => {
    /** Turns until the three are there, and until all are. */
    const turns = async (first: boolean): Promise<[number, number]> => {
      const f = fakeGl(), gl = f.gl as unknown as { getProgramParameter: (p: object, n: number) => unknown }, ask = gl.getProgramParameter.bind(gl), there = new Set<string>();
      let spent = 0, three = 0, n = 0;
      gl.getProgramParameter = (p, k) => ((spent += 3), ask(p, k));
      const now = performance.now.bind(performance), clock = vi.spyOn(performance, 'now').mockImplementation(() => now() + spent);
      const kit = new GLKit(f.gl);
      if (first) kit.first = (name) => name.startsWith('bare');
      for (const name of ['bare1', 'bare2', 'bare3', ...Array.from({ length: 20 }, (_, i) => `more${i}`)]) void kit.programAsync(name, 'v', name).then(() => there.add(name));
      f.finishAll();
      for (; there.size < 23 && n < 500; n++) {
        await vi.advanceTimersByTimeAsync(16);
        if (!three && ['bare1', 'bare2', 'bare3'].every((x) => there.has(x))) three = n + 1;
      }
      clock.mockRestore();
      return [three, n];
    };
    const [before, allBefore] = await turns(false), [now, all] = await turns(true);
    expect(now).toBeLessThan(before / 2);
    expect(all).toBeLessThanOrEqual(allBefore);
  });

  it('where some come first the looks follow quickly for a start, and then as everywhere', async () => {
    const wait = async (first: boolean, after: number): Promise<number> => {
      const f = fakeGl(), kit = new GLKit(f.gl);
      if (first) kit.first = (n) => n === 'bare';
      await vi.advanceTimersByTimeAsync(after);
      let there = false, ms = 0;
      void kit.programAsync('bare', 'v', 'f').then(() => (there = true));
      f.finishAll();
      for (; !there && ms < 200; ms++) await vi.advanceTimersByTimeAsync(1);
      return ms;
    };
    const plain = await wait(false, 0);
    expect(await wait(true, 0)).toBeLessThan(plain / 2);
    expect(await wait(true, 3000)).toBe(plain);
  });

  it('in a new browser they are made ready in turns: a few at a time, those of the first picture first, none after a press until its frames', async () => {
    const frames: (() => void)[] = [], f = fakeGl(), kit = new GLKit(f.gl), there: string[] = [];
    let press = (): void => {};
    kit.first = (n) => n.startsWith('bare');
    kit.turns = new PageTurns({ now: () => performance.now(), after: (ms, cb) => void setTimeout(cb, ms), frame: (cb) => void frames.push(cb), mark: () => () => true, onPress: (cb) => ((press = cb), () => {}) });
    const long = 'x'.repeat(9000);
    for (const n of ['a', 'b', 'c', 'bare']) void kit.programAsync(n, n, long).then(() => there.push(n));
    f.finishAll();
    const ready = (): number => f.calls.filter((c) => c === 'validate').length;
    await vi.advanceTimersByTimeAsync(5);
    expect(ready()).toBeLessThanOrEqual(2); // (9 KB each: one goes, and one may stand behind it)
    press();
    await vi.advanceTimersByTimeAsync(5);
    const then = ready();
    await vi.advanceTimersByTimeAsync(300);
    expect(ready()).toBe(then);
    for (let i = 0; i < 4; i++) frames.splice(0).forEach((cb) => cb()), await vi.advanceTimersByTimeAsync(1);
    for (let i = 0; i < 40; i++) frames.splice(0).forEach((cb) => cb()), await vi.advanceTimersByTimeAsync(16);
    expect(there[0]).toBe('bare');
    expect([...there].sort()).toEqual(['a', 'b', 'bare', 'c']);
    expect(ready()).toBe(4);
  });

  it('in turns, a program that cannot be linked says so, and one without the extension comes too', async () => {
    const turns = (): PageTurns => new PageTurns({ now: () => performance.now(), after: (ms, cb) => void setTimeout(cb, ms), frame: (cb) => void setTimeout(cb, 16), mark: () => () => true, onPress: () => () => {} });
    const bad = fakeGl({ failLink: 'vBad' }), kit = new GLKit(bad.gl);
    kit.turns = turns();
    const wrong = expect(kit.programAsync('bad', 'vBad', 'f')).rejects.toThrow(/link bad: bad link/);
    bad.finishAll();
    await vi.advanceTimersByTimeAsync(300);
    await wrong;
    const old = fakeGl({ parallel: false }), plain = new GLKit(old.gl);
    plain.turns = turns();
    const p = plain.programAsync('a', 'v', 'f');
    await vi.advanceTimersByTimeAsync(300);
    expect((await p).name).toBe('a');
  });

  it('those that come first hold nobody up while they are still being made', async () => {
    const f = fakeGl(), kit = new GLKit(f.gl), there: string[] = [];
    kit.first = (n) => n === 'bare';
    for (const n of ['bare', 'a', 'b', 'c']) void kit.programAsync(n, n, 'f').then(() => there.push(n));
    f.finish((n) => n !== 'bare');
    await vi.advanceTimersByTimeAsync(400);
    expect(there.sort()).toEqual(['a', 'b', 'c']);
    f.finishAll();
    await vi.advanceTimersByTimeAsync(200);
    expect(there).toContain('bare');
  });

  it('a program that is awaited alone is asked about at once: it would only come later for it', async () => {
    const f = fakeGl();
    const kit = new GLKit(f.gl);
    const a = kit.programAsync('a', 'vsA', 'fsA');
    f.finishAll();
    await vi.advanceTimersByTimeAsync(17);
    expect((await a).name).toBe('a');
    expect(f.calls).not.toContain('validate');
  });

  it('gpuIdle resolves when the fence signals (polled, not blocking)', async () => {
    const f = fakeGl({ busy: true });
    const kit = new GLKit(f.gl);
    let resolved = false;
    void kit.gpuIdle().then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(100);
    expect(resolved).toBe(false);
    f.signalFence();
    await vi.advanceTimersByTimeAsync(20);
    expect(resolved).toBe(true);
  });

  it('a lost context settles every pending compile (warmUp must not hang)', async () => {
    const f = fakeGl();
    let lost = false;
    (f.gl as unknown as { isContextLost: () => boolean }).isContextLost = () => lost;
    const kit = new GLKit(f.gl);
    const a = kit.programAsync('a', 'vsA', 'fsA');
    await vi.advanceTimersByTimeAsync(20);
    expect(kit.pendingCount).toBe(1);
    lost = true;
    await vi.advanceTimersByTimeAsync(20);
    await expect(a).rejects.toThrow(/context lost/);
    expect(kit.pendingCount).toBe(0);
  });

  it('target() asks the driver for framebuffer completeness only for formats it cannot vouch for', () => {
    const f = fakeGl();
    const C = { RGBA8: 100, RGBA16F: 101, RG8: 102, R8: 103, RGBA32UI: 104, FRAMEBUFFER_COMPLETE: 200 };
    let checks = 0;
    Object.assign(f.gl as unknown as Record<string, unknown>, C, {
      createFramebuffer: () => ({}),
      bindFramebuffer() {},
      createTexture: () => ({}),
      bindTexture() {},
      pixelStorei() {},
      texImage2D() {},
      texParameteri() {},
      framebufferTexture2D() {},
      drawBuffers() {},
      checkFramebufferStatus: () => (checks++, C.FRAMEBUFFER_COMPLETE),
    });
    const kit = new GLKit(f.gl);
    const fmt = (internalFormat: number) => ({ internalFormat, format: 0, type: 0 });
    // checkFramebufferStatus is a synchronous GPU round trip (stalls while shaders compile)
    kit.target(4, 4, [fmt(C.RGBA16F), fmt(C.RGBA16F)]);
    kit.target(4, 4, [fmt(C.RGBA8)]);
    kit.target(4, 4, [fmt(C.RG8), fmt(C.R8)]);
    expect(checks).toBe(0);
    kit.target(4, 4, [fmt(C.RGBA32UI)]);
    expect(checks).toBe(1);
  });

  it('gpuIdle gives up after its timeout', async () => {
    const f = fakeGl({ busy: true });
    const kit = new GLKit(f.gl);
    let resolved = false;
    void kit.gpuIdle(200).then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(250);
    expect(resolved).toBe(true);
  });
});

describe('cameraFor', () => {
  it('sits above the card centre at 1.4x the card diagonal (mm)', () => {
    const project = { canvas: { widthPx: 1500, heightPx: 2100, dpi: 300 } } as unknown as Project;
    const [x, y, z] = cameraFor(project);
    const mmPerPx = 25.4 / 300;
    expect(x).toBeCloseTo(750 * mmPerPx, 6);
    expect(y).toBeCloseTo(1050 * mmPerPx, 6);
    expect(z).toBeCloseTo(1.4 * Math.hypot(1500, 2100) * mmPerPx, 6);
  });
});

describe('renderer shaders', () => {
  it('every fragment shader has exactly one output', () => {
    // ANGLE (D3D11) compiles the pixel shader for one draw-buffer layout at link time; the first
    // draw with two enabled draw buffers recompiles it synchronously (seconds for the piece shader)
    for (const [name, , fs] of RENDER_PROGRAMS) {
      const outs = fs.match(/^\s*(layout\s*\([^)]*\)\s*)?out\s+\w+\s+\w+\s*;/gm) ?? [];
      expect(outs.length, name).toBe(1);
    }
  });

  it('program names are unique and the piece shader compiles first', () => {
    const names = RENDER_PROGRAMS.map((p) => p[0]);
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toBe('render-piece');
  });

  it('no fragment shader uses dynamic-length loops (FXC unrolls / compiles them very slowly)', () => {
    for (const [name, , fs] of RENDER_PROGRAMS) {
      const loops = fs.match(/for\s*\(\s*int\s+\w+\s*=\s*[^;]+;\s*\w+\s*<=?\s*[^;]+;/g) ?? [];
      for (const l of loops) {
        const bound = /<=?\s*([^;]+);/.exec(l)![1].trim();
        expect(/^(-?\d+|[A-Z_][A-Z0-9_]*)$/.test(bound), `${name}: ${l}`).toBe(true);
      }
    }
  });
});
