// The wrinkle picture is made in a worker, and here where that cannot be (smoothed.ts loadSmoothed). The texels are the same to the
// byte either way: tests/ui/wrinkles.mjs, in a browser.
import { describe, expect, it } from 'vitest';
import { decodeSmoothed, loadSmoothed } from '../smoothed';

const SIZE = 1024 * 1024 * 4;
type Reply = { data: unknown } | { fail: string } | null;
/** A worker that answers the address it is sent with `reply` (null: never answers). */
function fakeWorker(reply: Reply, seen: { sent: unknown[]; ended: number }): () => Worker {
  return () => {
    const w = {
      onmessage: null as ((e: { data: unknown }) => void) | null,
      onerror: null as ((e: { message: string }) => void) | null,
      postMessage(m: unknown) {
        seen.sent.push(m);
        queueMicrotask(() => {
          if (reply && 'data' in reply) w.onmessage?.({ data: reply.data });
          else if (reply) w.onerror?.({ message: reply.fail });
        });
      },
      terminate() {
        seen.ended++;
      },
    };
    return w as unknown as Worker;
  };
}

describe('the wrinkle picture', () => {
  const texels = new Uint8Array(SIZE).fill(7) as Uint8Array<ArrayBuffer>;
  const made = new Uint8Array(SIZE).fill(9) as Uint8Array<ArrayBuffer>;

  it('comes from the worker, which is sent the address and ended; nothing is made here', async () => {
    const seen = { sent: [] as unknown[], ended: 0 };
    let here = 0;
    const t = await loadSmoothed(fakeWorker({ data: texels }, seen), 'http://x/smoothed.png', async () => (here++, made));
    expect(t).toBe(texels);
    expect([seen.sent, seen.ended, here]).toEqual([['http://x/smoothed.png'], 1, 0]);
  });

  it('is made here when no worker can be made, when it fails, or answers with no picture', async () => {
    const throws = (): Worker => {
      throw new Error('no workers here');
    };
    for (const make of [
      throws,
      fakeWorker({ fail: 'script error' }, { sent: [], ended: 0 }),
      fakeWorker({ data: { error: 'no canvas in a worker' } }, { sent: [], ended: 0 }),
      fakeWorker({ data: new Uint8Array(16) }, { sent: [], ended: 0 }),
    ]) {
      const asked: string[] = [];
      expect(await loadSmoothed(make, 'http://x/smoothed.png', async (f) => (asked.push(f), made))).toBe(made);
      expect(asked).toEqual(['http://x/smoothed.png']);
    }
  });
});

describe('read without a canvas', () => {
  it('gives the bytes createImageBitmap and a 2D canvas gave (their sum, from tests/ui/wrinkles.mjs)', async () => {
    const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: URL): Uint8Array };
    const t = decodeSmoothed(new Uint8Array(fs.readFileSync(new URL('../smoothed.png', import.meta.url))));
    let sum = 0;
    for (const v of t) sum = (sum * 31 + v) >>> 0;
    expect([t.length, sum]).toEqual([SIZE, 676350176]);
  });
  it('refuses a picture it cannot read', () => {
    expect(() => decodeSmoothed(new Uint8Array(64))).toThrow();
  });
});
