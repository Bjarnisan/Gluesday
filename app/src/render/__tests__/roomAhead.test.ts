// The light of the room is read back before a picture waits for it, and is the same (EnvironmentMaps.ahead).
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EnvironmentMaps } from '../environment';
import { ENVIRONMENT_DEFS } from '../environmentDefs';
import type { GLKit } from '../glkit';
import type { Program } from '../glkit';

const [id, other] = Object.keys(ENVIRONMENT_DEFS) as (keyof typeof ENVIRONMENT_DEFS)[];
const numbers = (n: number): Float32Array => Float32Array.from({ length: n }, (_, i) => ((i * 37) % 101) / 64);

function rig() {
  const log: string[] = [];
  let signaled = false, through = true, kept: Float32Array | null = null;
  const own: Record<string, unknown> = {
    SIGNALED: 1,
    isContextLost: () => false,
    createBuffer: () => ({}),
    fenceSync: () => ({}),
    getSyncParameter: () => (signaled ? 1 : 0),
    readPixels: (...a: unknown[]) => {
      const to = a[6];
      log.push(typeof to === 'number' ? 'asked for' : 'waited for');
      if (to instanceof Float32Array) to.set(numbers(to.length));
      else kept = null;
    },
    getBufferSubData: (_t: number, _o: number, to: Float32Array) => (log.push('fetched'), to.set(numbers(to.length)), (kept = to)),
  };
  const gl = new Proxy(own, { get: (t, k: string) => (k in t ? t[k] : k === k.toUpperCase() ? k : () => null) });
  const program = new Proxy({}, { get: (_t, _k, self) => () => self }) as Program;
  const kit = { gl, colorBufferFloat: true, through: () => through, target: () => ({ bind() {}, dispose() {} }), drawQuad: () => void log.push('drawn') } as unknown as GLKit;
  void kept;
  return { env: new EnvironmentMaps(kit, () => program), log, signal: (v = true) => void (signaled = v), heavy: (v: boolean) => void (through = !v) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('comes without the page waiting, with the very numbers, and is asked for once', async () => {
  const at = rig(), now = at.env.roomSHOf(id);
  expect(at.log).toEqual(['drawn', 'waited for']);
  const { env, log, signal, heavy } = rig();
  env.ahead(id);
  env.ahead(id);
  await vi.advanceTimersByTimeAsync(50);
  expect(log).toEqual(['drawn', 'asked for']);
  // (there, but something heavy has been sent since: fetching it would wait for that)
  signal();
  heavy(true);
  await vi.advanceTimersByTimeAsync(50);
  expect(log).toHaveLength(2);
  heavy(false);
  await vi.advanceTimersByTimeAsync(10);
  expect(log).toEqual(['drawn', 'asked for', 'fetched']);
  expect([...env.roomSHOf(id)]).toEqual([...now]);
  env.ahead(id);
  expect(log).toHaveLength(3);
});

it('a picture that comes first reads it itself; another room takes the place of the one before', async () => {
  const { env, log, signal } = rig();
  env.ahead(id);
  const own = env.roomSHOf(id);
  expect(log).toEqual(['drawn', 'asked for', 'drawn', 'waited for']);
  signal();
  await vi.advanceTimersByTimeAsync(50);
  expect(log).toHaveLength(4);
  expect(env.roomSHOf(id)).toBe(own);
  signal(false);
  env.ahead(other);
  signal();
  await vi.advanceTimersByTimeAsync(10);
  expect(log.slice(4)).toEqual(['drawn', 'asked for', 'fetched']);
});
