/** Programs asked for after the start are made in a second canvas first, so that the browser keeps them (programsAhead.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLKit, type Hand } from '../glkit';
import { ProgramsAhead } from '../programsAhead';

/** A fake context: its programs are ready when the test says so. */
function fakeGl(log: string[], who: string) {
  let ready = false, lost = false, broken = false, through = true;
  const asked: string[] = [];
  const src = new Map<object, string>(), of = new Map<object, string>();
  const gl = {
    LINK_STATUS: 3,
    SIGNALED: 7,
    getExtension: (n: string) => {
      if (n === 'KHR_parallel_shader_compile') {
        log.push(`${who}: extension`);
        return { COMPLETION_STATUS_KHR: 1 };
      }
      return n === 'WEBGL_lose_context' ? { loseContext: () => void log.push(`${who}: given up`) } : {};
    },
    shaderSource: (s: object, t: string) => void src.set(s, t),
    attachShader: (p: object, s: object) => void of.set(p, src.get(s)!),
    linkProgram: (p: object) => void log.push(`${who}: link ${of.get(p)}`),
    getProgramParameter: (p: object, what: number) => {
      if (what === 1) return asked.push(of.get(p)!), ready;
      log.push(`${who}: read ${of.get(p)}`);
      return true;
    },
    getSyncParameter: () => (through ? 7 : 8),
    isContextLost: () => lost,
    createShader: () => {
      if (broken) throw new TypeError('no shader');
      return {};
    },
    ...Object.fromEntries(['createVertexArray', 'createBuffer', 'createProgram', 'fenceSync'].map((k) => [k, () => ({})])),
    ...Object.fromEntries(
      ['bindVertexArray', 'bindBuffer', 'bufferData', 'enableVertexAttribArray', 'vertexAttribPointer', 'compileShader', 'validateProgram', 'bindAttribLocation', 'deleteShader', 'deleteProgram', 'deleteSync', 'deleteBuffer', 'deleteVertexArray', 'flush'].map((k) => [k, () => {}]),
    ),
  };
  return { gl: gl as unknown as WebGL2RenderingContext, asked, busy: (on: boolean) => void (through = !on), ready: () => void (ready = true), lose: () => void (lost = true), breakIt: () => void (broken = true) };
}

describe('programs made ahead', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A kit whose start is over, and the second canvases it opens. */
  async function started(opened: (s: ReturnType<typeof fakeGl>) => void = () => {}) {
    const log: string[] = [], second: ReturnType<typeof fakeGl>[] = [];
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => (second.push(fakeGl(log, `second ${second.length + 1}`)), opened(second.at(-1)!), second.at(-1)!.gl) }) });
    const own = fakeGl(log, 'own'), kit = new GLKit(own.gl), first = kit.programAsync('start', 'v', 'start');
    own.ready();
    await vi.advanceTimersByTimeAsync(40);
    await first;
    log.length = 0;
    return { kit, log, second, own };
  }

  it('the start itself needs no second canvas', async () => {
    const { second } = await started();
    expect(second).toHaveLength(0);
  });

  it('a late program is linked in the second canvas before its extension is on, and only then in ours', async () => {
    const { kit, log, second } = await started();
    const p = kit.programAsync('glitter', 'v', 'glitter');
    await vi.advanceTimersByTimeAsync(200);
    expect(log).toEqual(['second 1: link glitter', 'second 1: extension']);
    expect(kit.pendingCount).toBe(1);
    second[0].ready();
    await vi.advanceTimersByTimeAsync(60);
    expect((await p).name).toBe('glitter');
    expect(log).toEqual(['second 1: link glitter', 'second 1: extension', 'second 1: read glitter', 'own: link glitter', 'second 1: given up', 'own: read glitter']);
  });

  it('what is asked for in one go shares one canvas; what comes meanwhile waits for the next', async () => {
    const { kit, log, second } = await started();
    const all = [kit.programAsync('a', 'v', 'a'), kit.programAsync('b', 'v', 'b')];
    await vi.advanceTimersByTimeAsync(50);
    all.push(kit.programAsync('c', 'v', 'c'));
    await vi.advanceTimersByTimeAsync(50);
    expect(second).toHaveLength(1);
    second[0].ready();
    await vi.advanceTimersByTimeAsync(50);
    expect(second).toHaveLength(2);
    expect(log.indexOf('second 1: given up')).toBeLessThan(log.indexOf('second 2: link c'));
    second[1].ready();
    await vi.advanceTimersByTimeAsync(60);
    expect(await Promise.all(all)).toHaveLength(3);
  });

  it('wanted at once: waits for the one that is being made, instead of making it twice', async () => {
    const { kit, log } = await started();
    const p = kit.programAsync('glitter', 'v', 'glitter');
    await vi.advanceTimersByTimeAsync(20);
    const now = kit.program('glitter', 'v', 'glitter');
    expect(log.slice(-3)).toEqual(['second 1: read glitter', 'own: link glitter', 'own: read glitter']);
    expect(await p).toBe(now);
    await vi.advanceTimersByTimeAsync(100);
    expect(log.filter((l) => l === 'own: link glitter')).toHaveLength(1);
  });

  it('a kit that goes away takes its second canvas with it', async () => {
    const { kit, log } = await started();
    const seen = vi.fn();
    void kit.programAsync('glitter', 'v', 'glitter').then(seen, seen);
    await vi.advanceTimersByTimeAsync(20);
    kit.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(log.at(-1)).toBe('second 1: given up');
    expect(seen).not.toHaveBeenCalled();
  });

  it('a second canvas that is broken from the start: ours makes them, and the next ones get a new canvas', async () => {
    const { kit, log, second } = await started((s) => { if (second.length === 1) s.breakIt(); });
    const all = [kit.programAsync('a', 'v', 'a'), kit.programAsync('b', 'v', 'b')];
    await vi.advanceTimersByTimeAsync(60);
    expect((await Promise.all(all)).map((p) => p.name)).toEqual(['a', 'b']);
    expect(log).toEqual(['own: link a', 'own: link b', 'second 1: given up', 'own: read a', 'own: read b']);
    const c = kit.programAsync('c', 'v', 'c');
    await vi.advanceTimersByTimeAsync(20);
    second[1].ready();
    await vi.advanceTimersByTimeAsync(60);
    expect((await c).name).toBe('c');
    expect(log).toContain('second 2: link c');
  });

  it('a second canvas lost while it is making: ours makes it, and the next ones get a new canvas', async () => {
    const { kit, log, second } = await started();
    const a = kit.programAsync('a', 'v', 'a');
    await vi.advanceTimersByTimeAsync(40);
    expect(log).not.toContain('own: link a');
    second[0].lose();
    await vi.advanceTimersByTimeAsync(60);
    expect((await a).name).toBe('a');
    const b = kit.programAsync('b', 'v', 'b');
    await vi.advanceTimersByTimeAsync(20);
    second[1].ready();
    await vi.advanceTimersByTimeAsync(60);
    expect((await b).name).toBe('b');
  });

  it('a kit that cannot be made on it: the canvas is given up and nobody waits', async () => {
    const log: string[] = [], done = vi.fn(), ahead = new ProgramsAhead(() => { throw new Error('no kit'); }, () => fakeGl(log, 'second').gl);
    void ahead.make('a', 'v', 'a').then(done);
    await vi.advanceTimersByTimeAsync(1);
    void ahead.make('b', 'v', 'b').then(done);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledTimes(2);
    expect(log).toEqual(['second: given up', 'second: given up']);
  });

  it('our own context lost meanwhile: whoever waits hears of it', async () => {
    const { kit, own, second } = await started();
    const said = expect(kit.programAsync('a', 'v', 'a')).rejects.toThrow('no shader');
    await vi.advanceTimersByTimeAsync(20);
    own.breakIt();
    second[0].ready();
    await vi.advanceTimersByTimeAsync(60);
    await said;
    expect(kit.pendingCount).toBe(0);
  });

  it('during a drag nothing is asked, finished or closed; when the hand is still it goes on', async () => {
    const { kit, log, second } = await started();
    let hand: Hand = 0;
    kit.hand = () => hand;
    const p = kit.programAsync('glitter', 'v', 'glitter');
    await vi.advanceTimersByTimeAsync(40);
    hand = 2;
    second[0].ready();
    const n = second[0].asked.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(second[0].asked).toHaveLength(n);
    hand = 0;
    await vi.advanceTimersByTimeAsync(17);
    hand = 2;
    await vi.advanceTimersByTimeAsync(5000);
    expect(log).toEqual(['second 1: link glitter', 'second 1: extension']);
    hand = 0;
    await vi.advanceTimersByTimeAsync(120);
    expect((await p).name).toBe('glitter');
    expect(log).toContain('second 1: given up');
  });

  it('what nobody waits for gives way to a click or a key too; what somebody waits for does not', async () => {
    const { kit, second } = await started();
    let hand: Hand = 1;
    kit.hand = () => hand;
    void kit.programAsync('later', 'v', 'later', true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(second).toHaveLength(0);
    hand = 0;
    await vi.advanceTimersByTimeAsync(100);
    hand = 1;
    const n = second[0].asked.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(second[0].asked).toHaveLength(n);
    // (now a draw wants it)
    const p = kit.programAsync('later', 'v', 'later');
    second[0].ready();
    await vi.advanceTimersByTimeAsync(160);
    expect((await p).name).toBe('later');
  });

  it('a program that is wanted has a canvas of its own: it does not wait for a long one that nobody waits for', async () => {
    const { kit, log, second } = await started();
    let hand: Hand = 0;
    kit.hand = () => hand;
    void kit.programAsync('later', 'v', 'later', true);
    await vi.advanceTimersByTimeAsync(40);
    hand = 1;
    const p = kit.programAsync('now', 'v', 'now');
    await vi.advanceTimersByTimeAsync(40);
    expect(log).toContain('second 2: link now');
    second[1].ready();
    await vi.advanceTimersByTimeAsync(80);
    expect((await p).name).toBe('now');
    expect(log).not.toContain('own: link later');
    // (its canvas goes when the hand rests)
    hand = 0;
    await vi.advanceTimersByTimeAsync(60);
    expect(log).toContain('second 2: given up');
  });

  it('at a start that makes them for the first time, what a card waits for does not stand behind what was waited for before, nor beside the one that takes long', async () => {
    const { kit, log, second } = await started();
    kit.atATime = 4;
    void kit.programAsync('whole', 'v', 'whole', 'alone');
    void kit.programAsync('table', 'v', 'table', true);
    await vi.advanceTimersByTimeAsync(700);
    expect(log.filter((l) => /link/.test(l))).toEqual(['second 1: link whole', 'second 2: link table']);
    void kit.programAsync('scissors', 'v', 'scissors');
    await vi.advanceTimersByTimeAsync(100);
    void kit.programAsync('knife', 'v', 'knife');
    await vi.advanceTimersByTimeAsync(100);
    expect(log.filter((l) => /link/.test(l)).slice(2)).toEqual(['second 3: link scissors', 'second 4: link knife']);
    // (three at most: then it is the turn of the last one)
    void kit.programAsync('tape', 'v', 'tape');
    await vi.advanceTimersByTimeAsync(100);
    void kit.programAsync('glue', 'v', 'glue');
    await vi.advanceTimersByTimeAsync(100);
    expect(second).toHaveLength(5);
    // (somebody waits for the long one now: it is asked about as such)
    void kit.programAsync('whole', 'v', 'whole');
    second[0].ready();
    await vi.advanceTimersByTimeAsync(600);
    expect(log).toContain('own: link whole');
  });
  it('wanted while it stands behind another that nobody waits for: that one is not put off either', async () => {
    const { kit, second } = await started();
    let hand: Hand = 0;
    kit.hand = () => hand;
    void kit.programAsync('first', 'v', 'first', true);
    await vi.advanceTimersByTimeAsync(40);
    void kit.programAsync('behind', 'v', 'behind', true);
    hand = 1;
    const p = kit.programAsync('behind', 'v', 'behind');
    second[0].ready();
    await vi.advanceTimersByTimeAsync(120);
    second[1].ready();
    await vi.advanceTimersByTimeAsync(120);
    expect((await p).name).toBe('behind');
  });

  it('what nobody waits for is asked about ever more rarely, what somebody waits for more often', async () => {
    const count = async (ahead: boolean) => {
      const { kit, second } = await started();
      void kit.programAsync('a', 'v', 'a', ahead);
      await vi.advanceTimersByTimeAsync(16000);
      return second[0].asked.length;
    };
    const often = await count(false), rare = await count(true);
    expect(often).toBeGreaterThan(150);
    expect(often).toBeLessThan(400);
    expect(rare).toBeLessThan(120);
    expect(rare).toBeGreaterThan(30);
  });

  it('somebody who never rests for long gets it too: after 10 s any short pause will do', async () => {
    const { kit, second } = await started();
    let pressed = true;
    kit.hand = (short) => (pressed || !short ? 2 : 0);
    const seen = vi.fn();
    void kit.programAsync('a', 'v', 'a').then(seen);
    await vi.advanceTimersByTimeAsync(20);
    second[0].ready();
    await vi.advanceTimersByTimeAsync(12000);
    expect(seen).not.toHaveBeenCalled();
    pressed = false;
    await vi.advanceTimersByTimeAsync(80);
    pressed = true;
    await vi.advanceTimersByTimeAsync(12000);
    pressed = false;
    await vi.advanceTimersByTimeAsync(80);
    expect(seen).toHaveBeenCalled();
  });

  it('about what nobody waits for the second canvas asks nothing while the card is still being drawn', async () => {
    const { kit, second, own } = await started();
    void kit.programAsync('a', 'v', 'a', true);
    await vi.advanceTimersByTimeAsync(40);
    own.busy(true);
    await vi.advanceTimersByTimeAsync(20);
    const n = second[0].asked.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(second[0].asked).toHaveLength(n);
    own.busy(false);
    await vi.advanceTimersByTimeAsync(80);
    expect(second[0].asked.length).toBeGreaterThan(n);
  });

  it('what nobody waits for is asked about only if the graphics process is at rest now, not a while ago', async () => {
    const { kit, second } = await started();
    void kit.programAsync('a', 'v', 'a', true);
    await vi.advanceTimersByTimeAsync(4000);
    const n = second[0].asked.length;
    // (from here on it is busy a moment after every question; the answer from before the pause says nothing)
    let calls = 0;
    (second[0].gl as unknown as { getSyncParameter: () => number }).getSyncParameter = () => (calls++ === 0 ? 7 : 8);
    await vi.advanceTimersByTimeAsync(1000);
    expect(second[0].asked).toHaveLength(n);
  });

  it('a small program does not lie there ready until the long one is made: the card\'s own canvas marks anew all the time, and is at rest all the same', async () => {
    const log: string[] = [], second: ReturnType<typeof fakeGl>[] = [], own = fakeGl(log, 'own'), at = new Map<object, number>();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => (second.push(fakeGl(log, 'second')), second.at(-1)!.gl) }) });
    // (the driver takes 6 ms to answer a mark, and the long program is never ready: our own canvas asks about it, and marks, every 16 ms)
    const gl = own.gl as unknown as { fenceSync: () => object; getSyncParameter: (x: object) => number; getProgramParameter: (p: object, what: number) => boolean }, { getProgramParameter } = gl;
    gl.fenceSync = () => { const m = {}; at.set(m, Date.now()); return m; };
    gl.getSyncParameter = (m) => (Date.now() - at.get(m)! >= 6 ? 7 : 8);
    gl.getProgramParameter = (p, what) => getProgramParameter(p, what) && (what !== 1 || own.asked.at(-1) !== 'long');
    const kit = new GLKit(own.gl), first = kit.programAsync('start', 'v', 'start');
    // (at a start that makes its programs for the first time)
    kit.atATime = 4;
    void kit.programAsync('long', 'v', 'long');
    own.ready();
    await vi.advanceTimersByTimeAsync(100);
    await first;
    let there = false;
    void kit.programAsync('sheet', 'v', 'sheet').then(() => (there = true));
    await vi.advanceTimersByTimeAsync(3000);
    expect(there).toBe(false);
    second[0].ready();
    await vi.advanceTimersByTimeAsync(800);
    expect(at.size).toBeGreaterThan(100);
    expect(there).toBe(true);
  });
  it('at a later start no second canvas is opened while the card is being drawn, wanted or not: the page waited for it at the first drag', async () => {
    for (const anew of [true, false]) {
      const log: string[] = [], second: ReturnType<typeof fakeGl>[] = [], own = fakeGl(log, 'own'), at = new Map<object, number>();
      vi.stubGlobal('document', { createElement: () => ({ getContext: () => (second.push(fakeGl(log, 'second')), second.at(-1)!.gl) }) });
      const gl = own.gl as unknown as { fenceSync: () => object; getSyncParameter: (x: object) => number; getProgramParameter: (p: object, what: number) => boolean }, { getProgramParameter } = gl;
      gl.fenceSync = () => { const m = {}; at.set(m, Date.now()); return m; };
      gl.getSyncParameter = (m) => (Date.now() - at.get(m)! >= 6 ? 7 : 8);
      gl.getProgramParameter = (q, what) => getProgramParameter(q, what) && (what !== 1 || own.asked.at(-1) !== 'long');
      const kit = new GLKit(own.gl), first = kit.programAsync('start', 'v', 'start');
      if (anew) kit.atATime = 4;
      void kit.programAsync('long', 'v', 'long');
      own.ready();
      await vi.advanceTimersByTimeAsync(100);
      await first;
      void kit.programAsync('held', 'v', 'held');
      await vi.advanceTimersByTimeAsync(300);
      expect(second.length, String(anew)).toBe(anew ? 1 : 0);
    }
  });

  it('a large program is made ready before the second canvas asks more about it, a small one that is waited for is not held up', async () => {
    for (const [fs, reads] of [['small', 1], ['x'.repeat(200000), 0]] as const) {
      const { kit, log, second } = await started();
      const p = kit.programAsync('a', 'v', fs);
      await vi.advanceTimersByTimeAsync(40);
      second[0].ready();
      await vi.advanceTimersByTimeAsync(120);
      expect((await p).name).toBe('a');
      expect(log.filter((l) => l.startsWith('second 1: read'))).toHaveLength(reads);
    }
  });

  it('what nobody waits for comes a few at a time with a rest between, and only one that is wanted jumps ahead', async () => {
    const { kit, log, second } = await started();
    for (const n of ['a', 'b', 'c', 'd', 'e']) void kit.programAsync(n, 'v', n, true);
    const links = () => log.filter((l) => /^second \d+: link/.test(l)).map((l) => l.slice(-1)).join('');
    await vi.advanceTimersByTimeAsync(100);
    expect(links()).toBe('ab');
    const e = kit.programAsync('e', 'v', 'e');
    second[0].ready();
    await vi.advanceTimersByTimeAsync(200);
    expect(links()).toBe('abe');
    second[1].ready();
    await vi.advanceTimersByTimeAsync(200);
    expect((await e).name).toBe('e');
    expect(links()).toBe('abe');
    await vi.advanceTimersByTimeAsync(400);
    expect(links()).toBe('abecd');
  });

  it('out of sight nothing is begun ahead; what somebody waits for is', async () => {
    const { kit, second } = await started();
    Object.assign(document, { visibilityState: 'hidden' });
    void kit.programAsync('later', 'v', 'later', true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(second).toHaveLength(0);
    void kit.programAsync('now', 'v', 'now');
    await vi.advanceTimersByTimeAsync(100);
    expect(second).toHaveLength(1);
    Object.assign(document, { visibilityState: 'visible' });
    await vi.advanceTimersByTimeAsync(100);
    expect(second).toHaveLength(2);
  });

  it('once the page is being left nothing is handed over or asked, wanted or not; it goes on if the page comes back', async () => {
    vi.resetModules();
    const on = new Map<string, () => void>();
    vi.stubGlobal('window', { addEventListener: (k: string, f: () => void) => on.set(k, f) });
    const fresh = (await import('../glkit')).GLKit;
    const log: string[] = [], own = fakeGl(log, 'own'), kit = new fresh(own.gl);
    const first = kit.programAsync('start', 'v', 'start');
    on.get('pagehide')!();
    own.ready();
    const n = own.asked.length, start = vi.fn();
    void first.then(start);
    void kit.programAsync('more', 'v', 'more');
    await vi.advanceTimersByTimeAsync(2000);
    expect(log.filter((l) => l.includes('link'))).toEqual(['own: link start']);
    expect(own.asked).toHaveLength(n);
    expect(start).not.toHaveBeenCalled();
    on.get('pageshow')!();
    await vi.advanceTimersByTimeAsync(200);
    expect(log.filter((l) => l.includes('link'))).toEqual(['own: link start', 'own: link more']);
    expect(start).toHaveBeenCalled();
  });

  it('no second canvas to be had: our own context makes it', async () => {
    const done = vi.fn();
    void new ProgramsAhead(() => { throw new Error('not asked'); }, () => null).make('a', 'v', 'f').then(done);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalled();
  });
});
