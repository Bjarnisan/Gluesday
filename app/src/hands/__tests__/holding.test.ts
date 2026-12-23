import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filmHands } from '../../film/hands';
import { createProject } from '../../model/factory';
import { beyond, doorFinger, handFor, Holding, reachesOver, turnFrom, type PaintHand } from '../holding';
import { packHands } from '../packed';
import { packedPictures } from '../received';
import { COME_MS, GO_MS, PLACE_MS, type Pose, type Room } from '../room';
import { setShowHands, useHands } from '../settings';
import { takes } from '../shape';

beforeEach(() => vi.stubGlobal('Path2D', class { rect() {} moveTo() {} lineTo() {} closePath() {} }));
afterEach(() => {
  useHands.setState({ on: false });
  vi.unstubAllGlobals();
});

const ctx = { setTransform() {} } as unknown as CanvasRenderingContext2D;
const room: Room = { w: 800, h: 600, mm: 3, dpr: 1 };

describe('hands that hold on to something that moves', () => {
  const at = (h: Holding, seen: { left: boolean; pose: Pose; part: string }[], now: number) => ((seen.length = 0), h.draw(ctx, room, now), seen);
  const made = (left = false) => {
    const seen: { left: boolean; pose: Pose; part: string }[] = [];
    const paint: PaintHand = (_, l, __, pose, part) => void seen.push({ left: l, pose, part });
    return { h: new Holding(left, paint), seen };
  };

  it('come, hold on, let go and leave, in less than half of the second a piece takes', () => {
    const { h, seen } = made();
    h.want('lead', { at: [100, 100], into: [1, 0] }, 0, 1);
    expect(at(h, seen, 0)).toHaveLength(0);
    h.want('lead', { at: [140, 100], into: [1, 0] }, COME_MS, 1);
    const held = [...at(h, seen, COME_MS)];
    expect(held.map((s) => s.part)).toEqual(['under', 'over']);
    expect(held[0].pose).toMatchObject({ at: [140, 100], pose: 'pinch', away: 0 });
    h.want('lead', null, 1000, 1);
    expect(at(h, seen, 1030)[0].pose.pose).toBe('open');
    expect(h.over(1000 + 60 + GO_MS + 1)).toBe(true);
    expect(COME_MS + GO_MS).toBeLessThan(PLACE_MS / 2);
  });

  it('a hand on its way out comes back from where it is', () => {
    const { h } = made();
    h.want('lead', { at: [100, 100] }, 0, 1);
    h.want('lead', null, 1000, 1);
    const out = h.away('lead', 1000 + 60 + GO_MS / 2);
    h.want('lead', { at: [100, 100] }, 1000 + 60 + GO_MS / 2, 1);
    expect(h.away('lead', 1000 + 60 + GO_MS / 2)).toBeLessThanOrEqual(out + 0.25);
    expect(h.away('lead', 1000 + 60 + GO_MS / 2 + COME_MS)).toBe(0);
  });

  it('the leading hand is the left one for somebody left-handed', () => {
    const { h, seen } = made(true);
    h.want('lead', { at: [100, 100] }, 0, 1);
    h.want('other', { at: [300, 100] }, 0, 1);
    expect(at(h, seen, 500).filter((s) => s.part === 'over').map((s) => s.left)).toEqual([true, false]);
  });

  it('the fingers go under the paper on the far side of the edge', () => {
    const [ring] = beyond({ at: [100, 100], into: [0, -80] }, 50);
    expect(Math.min(...ring.map((p) => p[1]))).toBeCloseTo(50);
    expect(Math.max(...ring.map((p) => p[1]))).toBeCloseTo(102.5);
    // (a small door hides no more of the hand than it is large)
    const [door] = beyond({ at: [100, 100], into: [20, 0] }, 50);
    expect(Math.max(...door.map((p) => p[0]))).toBeCloseTo(120);
    expect(Math.max(...door.map((p) => p[1]))).toBeCloseTo(124);
    expect(beyond({ at: [100, 100] }, 50)).toEqual([]);
    // (an arm from below on the right: under a right edge, over a left one)
    expect(reachesOver({ at: [0, 0], into: [-50, 0] }, [0.4, 0.9])).toBe(false);
    expect(reachesOver({ at: [0, 0], into: [50, 0] }, [0.4, 0.9])).toBe(true);
  });
});

describe('a door', () => {
  const hinge: [number, number] = [100, 100], shut: [number, number] = [40, 0];
  it('is opened by one finger from the side where it opens, which is gone before the door lies open', () => {
    const g = doorFinger(hinge, [140, 100], shut, true)!;
    expect(g).toMatchObject({ pose: 'point', out: [40, 0], at: [140, 100] });
    expect(doorFinger(hinge, [125, 100], shut, true)).not.toBeNull();
    expect(doorFinger(hinge, [108, 100], shut, true)).toBeNull();
    expect(doorFinger(hinge, [70, 100], shut, true)).toBeNull();
  });
  it('is shut from the other side, until it falls by itself', () => {
    expect(doorFinger(hinge, [65, 100], shut, false)!.out![0]).toBeLessThan(0);
    expect(doorFinger(hinge, [110, 100], shut, false)).toBeNull();
  });
  it('is opened by the hand on that side', () => {
    expect(handFor([40, 0], false)).toBe('lead');
    expect(handFor([-40, 0], false)).toBe('other');
    expect(handFor([-40, 0], true)).toBe('lead');
    expect(handFor([3, 40], true)).toBe('lead');
  });
  it('the arm comes from outside, but never from above', () => {
    for (const left of [false, true]) {
      const m = left ? -1 : 1;
      expect(turnFrom([m * 40, 0], left) * m).toBeCloseTo(1.35);
      expect(turnFrom([0, -40], left) * m).toBeCloseTo(1.35);
      expect(turnFrom([0, 40], left)).toBeCloseTo(0);
      expect(Math.cos(turnFrom([m * 40, -30], left))).toBeGreaterThan(0);
    }
  });
});

it('a small piece is held with the finger tips at its rim, a large one between fingers and thumb', () => {
  expect(takes(15)).toMatchObject({ pose: 'tips' });
  expect(takes(15).inside).toBeLessThan(takes(100).inside);
  expect(takes(100).pose).toBe('pinch');
});

describe('what is sent', () => {
  it('has the hands of the maker when their switch is on, also when they want less motion themselves', async () => {
    vi.doMock('../cut', () => ({ PX: 6, handsOf: () => [{ over: false, picture: { width: 10, height: 10 } }, { over: true, picture: { width: 10, height: 10 } }] }));
    vi.stubGlobal('OffscreenCanvas', class {
      constructor(public width: number, public height: number) {}
      getContext() { return { drawImage() {} }; }
      convertToBlob() { return Promise.resolve(new Blob([new Uint8Array([1, 2, 3])])); }
    });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const p = createProject({ name: 'x', sizeMm: { w: 148, h: 210 } });
    p.desk = { v: 1, events: [], left: true };
    try {
      setShowHands(true);
      const h = (await packHands(p, 'point', 'tips', 'point'))!;
      expect(h.left).toBe(true);
      expect(h.sets.map((s) => s.pose)).toEqual(['point', 'tips']);
      expect(packedPictures(h)).toHaveLength(8);
      expect(packedPictures(h).every((s) => /^data:image\/webp;base64,[A-Za-z0-9+/]+=*$/.test(s))).toBe(true);
      setShowHands(false);
      expect(await packHands(p, 'point')).toBeUndefined();
    } finally {
      setShowHands(false);
      vi.unstubAllGlobals();
      vi.doUnmock('../cut');
    }
  });
});

describe('with View > Show hands off', () => {
  it('a page for a receiver carries no hands, and a film has none', async () => {
    const p = createProject({ name: 'x', sizeMm: { w: 148, h: 210 } });
    expect(await packHands(p, 'pinch')).toBeUndefined();
    expect(packedPictures(undefined)).toEqual([]);
    expect(await filmHands({} as CanvasRenderingContext2D, p, 0.5, 4)).toBeNull();
  });
});
