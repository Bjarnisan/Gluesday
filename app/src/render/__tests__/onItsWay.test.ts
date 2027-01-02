// A file and the gates draw again until a picture holds no stand-in (render/onItsWay.ts).
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { drawWhole, lacksOf, type CanLack } from '../onItsWay';

const later = () => {
  let come!: () => void;
  const until = new Promise<void>((res) => (come = res));
  return { until, come };
};
const lack = (r: CanLack, name: string, until: Promise<unknown> | null) => {
  if (until) r.missedFullPiece = true;
  r.lacks!.set(name, until);
};
const never = () => new Promise<void>(() => {});

describe('drawWhole', () => {
  it('draws once when nothing is missing, also after an unfinished picture on screen', async () => {
    const r: CanLack = { missedFullPiece: true, lacks: new Map([['old', never()]]) };
    let n = 0;
    expect(await drawWhole(() => r, () => ++n)).toEqual({ drawn: 1, lacks: [] });
  });

  it('waits for everything that is missing, whatever it is, and gives the picture drawn after that', async () => {
    const r: CanLack = { lacks: new Map() }, a = later(), b = later();
    let ready = 0, n = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    onTestFinished(() => void vi.useRealTimers());
    const got = drawWhole(() => r, () => {
      n++;
      if (ready < 1) lack(r, 'a shader', a.until);
      if (ready < 2) lack(r, 'a shape', b.until);
      return ready === 2 ? 'whole' : 'stand-in';
    });
    await vi.advanceTimersByTimeAsync(120);
    expect(n).toBe(1);
    ready = 1;
    a.come();
    await vi.advanceTimersByTimeAsync(120);
    expect(n).toBe(1);
    ready = 2;
    b.come();
    await vi.advanceTimersByTimeAsync(120);
    expect(await got).toEqual({ drawn: 'whole', lacks: [] });
    expect(n).toBe(2);
  });

  it('names what never came', async () => {
    const r: CanLack = { lacks: new Map() };
    expect((await drawWhole(() => r, () => lack(r, 'a shape', never()), { limitMs: 60 })).lacks).toEqual(['a shape']);
    expect((await drawWhole(() => r, () => lack(r, 'a shape', Promise.resolve()), { again: 2 })).lacks).toEqual(['a shape']);
    expect((await drawWhole(() => r, () => lack(r, 'a shader', null))).lacks).toEqual(['a shader (did not compile)']);
    expect(lacksOf({})).toEqual([]);
  });

  it('does not wait on behalf of a renderer that is gone', async () => {
    const old: CanLack = { lacks: new Map() }, now: CanLack = { lacks: new Map() };
    let r = old;
    const got = await drawWhole(() => r, (time) => {
      if (time === 0) {
        lack(old, 'a shader', never());
        r = now;
      }
      return time;
    });
    expect(got).toEqual({ drawn: 1, lacks: [] });
  });
});
