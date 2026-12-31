/** Work in steps: the same result as at once, a few milliseconds at a time, the most urgent first, dropped when useless. */
import { describe, expect, it } from 'vitest';
import { finish } from '../steps';
import { afterPaint, IDLE, StepRunner, URGENT } from '../stepRunner';

/** A runner with its own clock: a step of `work` takes 2 ms, a slice is 5 ms; `quiet`: no input waits or came lately. */
function bench(quiet = () => false) {
  const log: string[] = [];
  let t = 0;
  const runner = new StepRunner(
    5,
    () => t,
    async () => {
      log.push('paint');
      await Promise.resolve();
    },
    async () => {
      log.push('frame');
      await Promise.resolve();
    },
    quiet,
  );
  function* work(name: string, n: number): Generator<void, number> {
    let sum = 0;
    try {
      for (let i = 0; i < n; i++) {
        t += 2;
        sum += i;
        log.push(name);
        yield;
      }
      return sum;
    } finally {
      log.push(`end ${name}`);
    }
  }
  return { log, runner, work };
}

describe('work in steps', () => {
  it('gives what the same work gives at once, and pauses every few milliseconds', async () => {
    const { log, runner, work } = bench();
    expect(await runner.run(work('a', 7)).done).toBe(finish(bench().work('a', 7)));
    expect(log.join(' ')).toBe('paint a a a paint a a a paint a end a');
    expect(runner.waiting).toBe(0);
  });

  it('a long job runs slices of up to 12 ms while the page is quiet, 5 ms as soon as it is not; others always 5 ms', async () => {
    let calm = true;
    const { log, runner, work } = bench(() => calm);
    await runner.run(work('a', 12), { long: true }).done;
    expect(log.join(' ')).toBe('paint a a a a a a paint a a a a a a frame end a');
    log.length = 0;
    await runner.run(work('b', 6)).done;
    expect(log.join(' ')).toBe('paint b b b paint b b b paint end b');
    log.length = 0;
    calm = false;
    await runner.run(work('c', 6), { long: true }).done;
    expect(log.join(' ')).toBe('paint c c c paint c c c paint end c');
  });

  it('waits for a picture on the screen when it has worked for a frame', async () => {
    const { log, runner, work } = bench();
    await runner.run(work('a', 12)).done;
    expect(log.join(' ')).toBe('paint a a a paint a a a paint a a a frame a a a paint end a');
  });

  it('goes on when no picture comes: the window was put away during the wait', async () => {
    const g = globalThis as Record<string, unknown>, had = { raf: g.requestAnimationFrame, doc: g.document };
    g.requestAnimationFrame = () => 1; // (never called back)
    g.document ??= { hidden: false };
    try {
      const from = performance.now();
      await afterPaint();
      expect(performance.now() - from).toBeLessThan(2000);
    } finally {
      g.requestAnimationFrame = had.raf;
      if (had.doc === undefined) delete g.document;
    }
  });

  it('runs the most urgent first, and goes on with the rest after', async () => {
    const { log, runner, work } = bench();
    const idle = runner.run(work('i', 2), { urgency: IDLE });
    const soon = runner.run(work('s', 2));
    const urgent = runner.run(work('u', 2), { urgency: URGENT });
    await Promise.all([idle.done, soon.done, urgent.done]);
    expect(log.filter((x) => x.length === 1).join('')).toBe('uussii');
  });

  it('drops a job that a newer one of the same key replaces, or that is cancelled, and runs its finally', async () => {
    const { log, runner, work } = bench();
    const old = runner.run(work('old', 100), { key: 'glue' });
    await Promise.resolve();
    await Promise.resolve();
    const made = runner.run(work('new', 2), { key: 'glue' });
    const gone = runner.run(work('gone', 2));
    gone.cancel();
    expect(await old.done).toBeUndefined();
    expect(await made.done).toBe(1);
    expect(await gone.done).toBeUndefined();
    expect(log).toContain('end old');
    expect(log.filter((x) => x === 'old').length).toBeLessThan(100);
    expect(log).not.toContain('gone');
  });

  it('can be run to its end at once', async () => {
    const { runner, work } = bench();
    const job = runner.run(work('a', 50));
    expect(job.now()).toBe(1225);
    expect(await job.done).toBe(1225);
    expect(runner.waiting).toBe(0);
  });

  it('can drop itself from inside a step, and passes an error on without stopping the others', async () => {
    const { runner, work } = bench();
    let self: { cancel(): void } | null = null;
    function* quits(): Generator<void, number> {
      yield;
      self!.cancel();
      yield;
      return 1;
    }
    function* breaks(): Generator<void, number> {
      yield;
      throw new Error('no');
    }
    const a = runner.run(quits());
    self = a;
    const b = runner.run(breaks());
    const c = runner.run(work('c', 3));
    const failed = b.done.then(() => 'ok', (e: Error) => e.message);
    expect(await a.done).toBeUndefined();
    expect(await failed).toBe('no');
    expect(await c.done).toBe(3);
  });
});
