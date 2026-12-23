import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { filmHands } from '../../film/hands';
import { createProject } from '../../model/factory';
import { beyond, Holding, reachesOver, type PaintHand } from '../holding';
import { packedPictures, packHands } from '../packed';
import { COME_MS, GO_MS, PLACE_MS, type Pose, type Room } from '../room';
import { useHands } from '../settings';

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

describe('with View > Show hands off', () => {
  it('a page for a receiver carries no hands, and a film has none', async () => {
    const p = createProject({ name: 'x', sizeMm: { w: 148, h: 210 } });
    expect(await packHands(p)).toBeUndefined();
    expect(packedPictures(undefined)).toEqual([]);
    expect(await filmHands({} as CanvasRenderingContext2D, p, 0.5, 4)).toBeNull();
  });
});
