/** The plan of the paper wave (UI-34, 35, 36, 39, SKL-67). How it plays in a browser: tests/ui/craft.mjs. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BEGIN_AT_ONCE, PIECE_MAX_MS, pieceFrames, playWave, planWave, waveDuration, type PieceBox, type PieceKind } from '../wave';

const box = (x: number, y: number, w = 40, h = 30): PieceBox => ({ x, y, w, h, kind: 'chip' });
const grid = Array.from({ length: 60 }, (_, i) => box((i % 10) * 140, Math.floor(i / 10) * 140));

describe('how long a wave lasts (UI-36)', () => {
  it('220 + 520 x the change, between 220 and 700 ms', () => {
    expect(waveDuration(0)).toBe(220);
    expect(waveDuration(0.25)).toBe(350);
    expect(waveDuration(-0.5)).toBe(480);
    expect(waveDuration(1)).toBe(700);
    expect(waveDuration(-1)).toBe(700);
  });
  it('depends on the size of the change, not on the level (UI-32)', () => {
    const p = (from: number, to: number) => planWave({ from, to, origin: { x: 0, y: 0 }, pieces: grid });
    expect(p(0, 0.25).duration).toBe(p(0.75, 1).duration);
    expect(p(0, 0.25).pieces).toEqual(p(1, 0.75).pieces);
  });
});

describe('who moves when (UI-35, UI-36)', () => {
  for (const change of [0.01, 0.25, 0.5, 1]) {
    const plan = planWave({ from: 0, to: change, origin: { x: 700, y: 420 }, pieces: grid });
    it(`every piece starts and ends inside the wave (change ${change})`, () => {
      for (const p of plan.pieces) {
        expect(p.delay).toBeGreaterThanOrEqual(0);
        expect(p.delay + p.duration).toBeLessThanOrEqual(plan.duration);
        expect(p.duration).toBeLessThanOrEqual(PIECE_MAX_MS);
      }
      expect(Math.max(...plan.pieces.map((p) => p.delay + p.duration))).toBe(plan.duration);
    });
  }
  it('spreads out from where the change was made', () => {
    const plan = planWave({ from: 0.5, to: 1, origin: { x: 0, y: 0 }, pieces: [box(5, 5), box(300, 0), box(900, 0)] });
    const d = plan.pieces.map((p) => p.delay);
    expect(d[0]).toBeLessThan(d[1]);
    expect(d[1]).toBeLessThan(d[2]);
  });
  it('a big sheet under the hand starts at once', () => {
    const plan = planWave({ from: 0, to: 1, origin: { x: 500, y: 500 }, pieces: [box(0, 0, 1000, 1000), box(1200, 500)] });
    expect(plan.pieces[0].delay).toBe(0);
  });
  it('the pointer has one moment, half way', () => {
    expect(planWave({ from: 0, to: 1, origin: { x: 0, y: 0 }, pieces: grid }).midpoint).toBe(350);
  });
  it('an empty screen is fine', () => {
    expect(planWave({ from: 0, to: 1, origin: { x: 0, y: 0 }, pieces: [] }).pieces).toEqual([]);
  });
});

describe('how a piece moves (UI-34, UI-35)', () => {
  const kinds: PieceKind[] = ['chip', 'sheet', 'tape'];
  const turn = (f: Keyframe) => Math.abs(parseFloat(String(f.rotate)));
  it('starts and ends exactly at rest, so nothing jumps', () => {
    for (const k of kinds)
      for (const dir of ['up', 'down'] as const) {
        const f = pieceFrames(k, dir, 80, 1);
        expect(f[f.length - 1]).toEqual(f[0]);
        expect(f[0]).toMatchObject({ translate: '0px 0px', rotate: '0deg' });
      }
  });
  it('scissors take several snips going down, the knife one pass going up', () => {
    expect(pieceFrames('chip', 'down', 80, 1).length).toBeGreaterThan(pieceFrames('chip', 'up', 80, 1).length);
  });
  it('only translate, rotate and the opacity of tape: nothing that lays anything out', () => {
    for (const k of kinds) for (const f of pieceFrames(k, 'down', 80, 1)) for (const p of Object.keys(f)) expect(['translate', 'rotate', 'offset', ...(k === 'tape' ? ['opacity'] : [])]).toContain(p);
  });
  it('a big sheet turns so little that its edge moves no more than about 2 px', () => {
    for (const size of [200, 600, 1400]) {
      const deg = Math.max(...pieceFrames('sheet', 'down', size, 1).map(turn));
      expect(Math.tan((deg * Math.PI) / 180) * (size / 2)).toBeLessThanOrEqual(2);
    }
  });
});

describe('playing it: spread out, and nothing left behind (NFR-091)', () => {
  afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));
  /** 60 chips in a page without a browser; a picture every `every` ms. */
  function page(every = 16) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const log: { t: number; what: string }[] = [], at = () => Math.round(performance.now() - t0);
    let picture = 0;
    const pieces = Array.from({ length: 60 }, (_, i) => {
      const own = new Map<string, string>();
      return {
        own, begun: [] as number[], from: 0, off: 0,
        style: { setProperty: (k: string, v: string) => (own.set(k, v), log.push({ t: at(), what: 'own' })), removeProperty: (k: string) => own.delete(k) },
        closest: () => null,
        getBoundingClientRect: () => ({ left: (i % 10) * 100, top: Math.floor(i / 10) * 100, width: 40, height: 30, right: (i % 10) * 100 + 40, bottom: Math.floor(i / 10) * 100 + 30 }),
        animate() { this.begun.push(picture); const a = { set currentTime(v: number) { p.from = v; }, cancel: () => void p.off++ }, p = this; return a; },
      };
    });
    vi.stubGlobal('document', { activeElement: null, body: {}, querySelectorAll: (q: string) => (q.includes('.pk-btn') ? pieces : []) });
    vi.stubGlobal('window', { innerWidth: 1000, innerHeight: 700 });
    vi.stubGlobal('getComputedStyle', () => ({ color: '' }));
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(() => (picture++, f()), every));
    vi.stubGlobal('cancelAnimationFrame', (h: number) => clearTimeout(h));
    const t0 = performance.now(), root = { worn: [] as number[], ended: 0, held: 0 };
    const play = (from = 0, to = 1) => playWave({ from, to, origin: { x: 0, y: 0 }, wear: () => ((root.held = pieces.filter((p) => p.own.get('--pk-tilt') === '1.96').length), root.worn.push(at())), onEnd: () => root.ended++ });
    return { pieces, root, play, clean: () => pieces.every((p) => p.own.size === 0) };
  }

  it('a few pieces begin in each picture, the root changes once half way, and pieces not reached yet hold the old look', () => {
    const { pieces, root, play, clean } = page();
    play();
    vi.advanceTimersByTime(340);
    expect(root.worn).toEqual([]);
    const reached = pieces.filter((p) => p.begun.length).length;
    expect(reached).toBeGreaterThan(5);
    expect(reached).toBeLessThan(55);
    expect(pieces.filter((p) => p.own.get('--pk-tilt') === '0')).toHaveLength(reached); // (they have the new one already)
    vi.advanceTimersByTime(600);
    expect(root.worn).toEqual([350]);
    expect(root.held).toBeGreaterThan(5);
    expect(pieces.every((p) => p.begun.length === 1)).toBe(true);
    const of = pieces.map((p) => p.begun[0]);
    for (const n of new Set(of)) expect(of.filter((x) => x === n).length).toBeLessThanOrEqual(BEGIN_AT_ONCE);
    expect(root.ended).toBe(1);
    expect(clean()).toBe(true);
  });

  it('stopped at any moment it leaves the new look, once, and nothing on the pieces; not the root when another wave follows', () => {
    for (const ms of [0, 20, 200, 349, 351, 500, 730]) {
      const { root, play, clean } = page(), stop = play();
      vi.advanceTimersByTime(ms);
      stop();
      stop();
      vi.advanceTimersByTime(3000);
      expect([ms, root.worn.length, root.ended, clean()]).toEqual([ms, 1, 0, true]);
      vi.useRealTimers();
    }
    const { root, play, clean } = page(), stop = play();
    vi.advanceTimersByTime(200);
    stop(true);
    vi.advanceTimersByTime(3000);
    expect([root.worn.length, clean()]).toEqual([0, true]);
  });

  it('ends in time where pictures are rare: what is late begins part of the way', () => {
    const { pieces, root, play, clean } = page(300);
    play();
    vi.advanceTimersByTime(1100);
    expect([root.worn, root.ended, clean()]).toEqual([[350], 1, true]);
    expect(Math.max(...pieces.map((p) => p.from))).toBeGreaterThan(100);
  });
});
