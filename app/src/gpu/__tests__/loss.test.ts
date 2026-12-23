/** The graphics card restarted under a job or a canvas (NFR-100): who is told, what is done again, and what is said. */
import { describe, expect, it, vi } from 'vitest';
import { failText, GpuLostError, LOST_TEXT, noteGpuDeviceLost, redoIfLost, releaseGpu, watchGpu, gpuJobSpoilt } from '../loss';

/** A canvas with a context that can be lost. */
function canvas() {
  const fns: (() => void)[] = [];
  let lost = false;
  const c = {
    addEventListener: (t: string, f: () => void) => void (t === 'webglcontextlost' && fns.push(f)),
    getContext: () => ({ getExtension: () => ({ loseContext: () => c.lose() }) }),
    lose: () => {
      lost = true;
      fns.forEach((f) => f());
    },
    get lost() {
      return lost;
    },
  };
  return c;
}
const made = () => {
  const c = canvas();
  watchGpu(c as unknown as HTMLCanvasElement);
  return c;
};

describe('a job under which the graphics card is restarted', () => {
  it('runs once when nothing happens', async () => {
    const job = vi.fn(async () => (made(), 'film'));
    expect(await redoIfLost('film', job)).toBe('film');
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('begins again once, also when the lost job gave something back (empty pictures)', async () => {
    let n = 0;
    const got = await redoIfLost('film', async () => {
      const c = made();
      if (++n === 1) c.lose();
      return n;
    });
    expect(got).toBe(2);
    expect(n).toBe(2);
  });

  it('begins again when the loss made it throw, and the error is not shown', async () => {
    let n = 0;
    const got = await redoIfLost('picture', async () => {
      const c = made();
      if (++n === 1) {
        c.lose();
        throw new Error('Encoding error. (Unexpected frame format.)');
      }
      return 'ok';
    });
    expect(got).toBe('ok');
  });

  it('lost a second time: our own words, and no third go', async () => {
    const job = vi.fn(async () => void made().lose());
    const e = await redoIfLost('film', job).catch((x) => x);
    expect(e).toBeInstanceOf(GpuLostError);
    expect(e.message).toBe(LOST_TEXT.film);
    expect(job).toHaveBeenCalledTimes(2);
    expect(failText('The film could not be made: ', e)).toBe('The graphics card was restarted while the film was being made. Try again.');
    expect(failText('The film could not be made: ', new Error('no room'))).toBe('The film could not be made: no room');
  });

  it('another error is passed on at once, and so is a cancel', async () => {
    const job = vi.fn(async () => Promise.reject(new Error('no room')));
    await expect(redoIfLost('film', job)).rejects.toThrow('no room');
    expect(job).toHaveBeenCalledTimes(1);
    const ctl = new AbortController();
    const cancelled = vi.fn(async () => {
      made().lose();
      ctl.abort();
      throw new DOMException('cancelled', 'AbortError');
    });
    await expect(redoIfLost('film', cancelled, { signal: ctl.signal })).rejects.toThrow('cancelled');
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it('does not count a context that was given up on purpose, or an old one of somebody else', async () => {
    const old = made();
    const job = vi.fn(async () => {
      const c = made();
      releaseGpu(c as unknown as HTMLCanvasElement);
      old.lose(); // (the browser drops the oldest context when there are too many)
      return 1;
    });
    await redoIfLost('film', job);
    expect(job).toHaveBeenCalledTimes(1);
  });

  it('counts an old canvas that the job says it draws on, and the WebGPU device', async () => {
    const mine = made();
    let n = 0;
    await redoIfLost('picture', async () => void (++n === 1 && mine.lose()), { uses: () => [mine] });
    expect(n).toBe(2);
    n = 0;
    await redoIfLost('picture', async () => void (++n === 1 && noteGpuDeviceLost()));
    expect(n).toBe(2);
  });

  // (the context knows at once, the event comes later; a job that fails at once tidies its canvas away before it)
  it('counts a canvas that was already dead when the failing job gave it up', async () => {
    let n = 0;
    const got = await redoIfLost('film', async () => {
      const c = made();
      let dead = false;
      Object.assign(c, { getContext: () => ({ isContextLost: () => dead, getExtension: () => null }) });
      if (++n === 1) {
        dead = true;
        try {
          throw new Error('Encoding error.');
        } finally {
          releaseGpu(c as unknown as HTMLCanvasElement);
        }
      }
      return 'film';
    });
    expect(got).toBe('film');
  });

  it('a long drawing loop can see that it is for nothing', async () => {
    let n = 0;
    const seen: boolean[] = [];
    await redoIfLost('film', async () => {
      const c = made();
      seen.push(gpuJobSpoilt());
      if (++n === 1) c.lose();
      seen.push(gpuJobSpoilt());
    });
    expect(seen).toEqual([false, true, false, false]);
  });

  it('the owner of a canvas is told, not for a release, and no longer after it stops listening', () => {
    const lost = vi.fn();
    const a = canvas(), b = canvas(), c = canvas();
    watchGpu(a as unknown as HTMLCanvasElement, lost);
    a.lose();
    expect(lost).toHaveBeenCalledTimes(1);
    watchGpu(b as unknown as HTMLCanvasElement, lost);
    releaseGpu(b as unknown as HTMLCanvasElement);
    expect(b.lost).toBe(true);
    expect(lost).toHaveBeenCalledTimes(1);
    watchGpu(c as unknown as HTMLCanvasElement, lost)();
    c.lose();
    expect(lost).toHaveBeenCalledTimes(1);
  });
});
