/** The desk's picture is moved with the view and painted anew only when it must be (NFR-191). */
import { describe, expect, it } from 'vitest';
import type { DeskScene, DeskView } from '../types';
import { DESK_MARGIN, deskMove, scrapBox, withMargin } from '../ui/deskMove';

const view = (o: Partial<DeskView> = {}): DeskView => ({ x: 400, y: 100, pxPerMm: 4, width: 1400, height: 1000, dpr: 1.5, light: { dir: [0.3, 0.4, 0.8], rgb: [1, 1, 1] }, keepOut: { x0: 0, y0: 0, x1: 148, y1: 210 }, ...o });
const WIDE = [-1000, -1000, 1000, 1000] as const;
/** Where a card point (mm) is seen, viewport px, when the picture painted for `was` is moved for `now`. */
const seen = (was: DeskView, now: DeskView, mm: number): number => {
  const p = withMargin(was), m = deskMove(was, now, WIDE)!;
  return m.k * (p.x + mm * p.pxPerMm) + m.x - DESK_MARGIN;
};

describe('the desk moves with the view', () => {
  it('the same view: not moved at all', () => expect(deskMove(view(), view(), WIDE)).toEqual({ x: 0, y: 0, k: 1 }));

  it('a pan: every scrap where the view says, by whole device px', () => {
    const now = view({ x: 437.3, y: 61 }), m = deskMove(view(), now, WIDE)!;
    expect(Math.abs(seen(view(), now, 30) - (437.3 + 30 * 4))).toBeLessThanOrEqual(0.5 / 1.5 + 1e-9);
    expect((m.x * 1.5) % 1).toBeCloseTo(0, 9);
    expect(m.y).toBeCloseTo(-39, 0);
  });

  it('a zoom about a point: every scrap where the view says', () => {
    const k = 1.2, now = view({ pxPerMm: 4 * k, x: 700 - 300 * k, y: 500 - 400 * k });
    for (const mm of [-60, 0, 75, 200]) expect(seen(view(), now, mm)).toBeCloseTo(now.x + mm * now.pxPerMm, 6);
  });

  it('painted anew: further than the margin, much larger or smaller, another light, size or card', () => {
    expect(deskMove(view(), view({ x: 400 + DESK_MARGIN }), WIDE)).not.toBeNull();
    expect(deskMove(view(), view({ x: 402 + DESK_MARGIN }), WIDE)).toBeNull();
    expect(deskMove(view(), view({ y: 98 - DESK_MARGIN }), WIDE)).toBeNull();
    expect(deskMove(view(), view({ pxPerMm: 7 }), WIDE)).toBeNull();
    expect(deskMove(view(), view({ pxPerMm: 1.9 }), [0, 0, 1, 1])).toBeNull();
    expect(deskMove(view(), view({ light: { dir: [0.3, 0.4, 0.8], rgb: [1, 1, 0.9] } }), WIDE)).toBeNull();
    expect(deskMove(view(), view({ width: 1300 }), WIDE)).toBeNull();
    expect(deskMove(view(), view({ keepOut: null }), WIDE)).toBeNull();
  });

  it('however far, when all the scraps are in the picture already', () => {
    expect(deskMove(view(), view({ x: 900, y: 500 }), [-40, 0, 190, 200])).not.toBeNull();
  });
});

it('knows where the scraps lie, with room for their shadows, and glue spots too', () => {
  const scrap = { key: 'a', kind: 'offcut', x: 200, y: 50, rot: 1, rings: [[[-3, -4], [3, -4], [0, 5]]] };
  const film = { key: 'b', kind: 'film', x: 0, y: 0, rot: 0, rings: [], discs: [[-30, 10, 2]] };
  const scene = { card: { w: 148, h: 210 }, scraps: [scrap, film] } as unknown as DeskScene;
  expect(scrapBox(scene)).toEqual([-32, 8, 217, 67]);
  expect(scrapBox(scene)).toBe(scrapBox(scene));
});
