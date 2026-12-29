/** The desk's picture is moved with the view and made anew only when it is not enough (NFR-191). */
import { describe, expect, it } from 'vitest';
import type { DeskScene, DeskView } from '../types';
import { around, DESK_MARGIN, deskMove, farView, reachesFurther, reaching, scrapBox, seenBy, type Painted } from '../ui/deskMove';

const view = (o: Partial<DeskView> = {}): DeskView => ({ x: 400, y: 100, pxPerMm: 4, width: 1400, height: 1000, dpr: 1.5, light: { dir: [0.3, 0.4, 0.8], rgb: [1, 1, 1] }, keepOut: { x0: 0, y0: 0, x1: 148, y1: 210 }, ...o });
/** A scene whose scraps lie in this box (one glue spot in each corner). */
const scene = (x0: number, y0: number, x1: number, y1: number): DeskScene =>
  ({ card: { w: 148, h: 210 }, scraps: [{ key: 'a', kind: 'film', x: 0, y: 0, rot: 0, rings: [], discs: [[x0, y0, 0], [x1, y1, 0]] }] }) as unknown as DeskScene;
const WIDE = scene(-1000, -1000, 1000, 1000);
const painted = (o: Partial<Painted> = {}): Painted => ({ scene: WIDE, view: view(), region: around(view()), ...o });
/** Where a card point (mm) is seen, viewport px, when the picture `p` is moved for `now`. */
const seen = (p: Painted, now: DeskView, mm: number): number => {
  const v = seenBy(p.view, p.region), m = deskMove(p, now)!;
  return p.region.x0 + m.x + m.k * (v.x + mm * v.pxPerMm);
};

describe('the desk moves with the view', () => {
  it('the same view: not moved at all', () => expect(deskMove(painted(), view())).toEqual({ x: 0, y: 0, k: 1, enough: true, covers: true }));

  it('a pan: every scrap where the view says, by whole device px', () => {
    const now = view({ x: 437.3, y: 61 }), m = deskMove(painted(), now)!;
    expect(Math.abs(seen(painted(), now, 30) - (437.3 + 30 * 4))).toBeLessThanOrEqual(0.5 / 1.5 + 1e-9);
    expect((m.x * 1.5) % 1).toBeCloseTo(0, 9);
    expect(m.y).toBeCloseTo(-39, 0);
    expect(m.enough).toBe(true);
  });

  it('a zoom about a point: every scrap where the view says, whatever the picture reaches', () => {
    const k = 1.2, now = view({ pxPerMm: 4 * k, x: 700 - 300 * k, y: 500 - 400 * k });
    for (const p of [painted(), painted({ region: reaching(view(), scrapBox(WIDE)) })])
      for (const mm of [-60, 0, 75, 200]) expect(seen(p, now, mm)).toBeCloseTo(now.x + mm * now.pxPerMm, 6);
  });

  it('not enough: further than it reaches, or much larger or smaller; it is still moved', () => {
    const enough = (o: Partial<DeskView>, p = painted()): boolean => deskMove(p, view(o))!.enough;
    expect(enough({ x: 400 + DESK_MARGIN })).toBe(true);
    expect(enough({ x: 402 + DESK_MARGIN })).toBe(false);
    expect(enough({ y: 98 - DESK_MARGIN })).toBe(false);
    expect(enough({ pxPerMm: 7 })).toBe(false);
    expect(enough({ pxPerMm: 1.9 }, painted({ scene: scene(0, 0, 1, 1) }))).toBe(false);
    // (however far, when all the scraps are in the picture)
    expect(enough({ x: 900, y: 500 }, painted({ scene: scene(-40, 0, 190, 200) }))).toBe(true);
  });

  it('stretched too far it is not enough, but it still covers: a zoom in goes on with it', () => {
    const m = deskMove(painted({ scene: scene(-40, 0, 190, 200) }), view({ pxPerMm: 4 * 3, x: 700 - 300 * 3, y: 500 - 400 * 3 }))!;
    expect([m.enough, m.covers]).toEqual([false, true]);
    // a zoom out past what it reaches: scraps are missing
    const out = deskMove(painted(), view({ pxPerMm: 1.5, x: 700 - 300 * 1.5 / 4, y: 500 - 400 * 1.5 / 4 }))!;
    expect([out.enough, out.covers]).toEqual([false, false]);
  });

  it('another light, size or photographed card: to be painted now', () => {
    expect(deskMove(painted(), view({ light: { dir: [0.3, 0.4, 0.8], rgb: [1, 1, 0.9] } }))).toBeNull();
    expect(deskMove(painted(), view({ width: 1300 }))).toBeNull();
    expect(deskMove(painted(), view({ keepOut: null }))).toBeNull();
  });
});

describe('how far a picture made in steps reaches', () => {
  it('no further than the margin where nothing lies, half the viewport where something does', () => {
    expect(reaching(view(), [-10, -10, 160, 220])).toEqual(around(view()));
    const r = reaching(view(), [-1000, -10, 160, 1000]);
    expect([r.x0, r.y0, r.x0 + r.w, r.y0 + r.h]).toEqual([-700, -120, 1520, 1500]);
  });
  it('to a scrap that lies a little outside, not beyond it, by whole device px', () => {
    const r = reaching(view(), [-160.1, 0, 160, 200]); // (at 400 - 640.4 css px)
    expect(r.x0).toBeLessThanOrEqual(-240.4);
    expect(r.x0).toBeGreaterThan(-241.1);
    expect(Math.abs((r.x0 * 1.5) % 1)).toBeCloseTo(0, 6);
  });
  it('holds no more than its share of px on a large screen', () => {
    const big = view({ width: 2560, height: 1400, dpr: 2 }), r = reaching(big, [-9000, -9000, 9000, 9000]);
    expect(r.w * r.h * 4).toBeLessThanOrEqual(Math.max(14_000_000, (2560 + 240) * (1400 + 240) * 4));
  });
});

it('a picture of the viewport and its margin is made again, further out, while the view rests, where scraps lie beyond it', () => {
  // scraps far around the card: the painted margin does not reach them, a picture made in steps would
  expect(reachesFurther(painted(), view())).toBe(true);
  expect(reachesFurther(painted({ region: reaching(view(), scrapBox(WIDE)) }), view())).toBe(false);
  // scraps only on and right by the card: the margin reaches as far as any picture would
  const near = scene(10, 10, 100, 150);
  expect(reachesFurther(painted({ scene: near }), view())).toBe(false);
});

it('knows where the scraps lie, with room for their shadows, and glue spots too', () => {
  const scrap = { key: 'a', kind: 'offcut', x: 200, y: 50, rot: 1, rings: [[[-3, -4], [3, -4], [0, 5]]] };
  const film = { key: 'b', kind: 'film', x: 0, y: 0, rot: 0, rings: [], discs: [[-30, 10, 2]] };
  const sc = { card: { w: 148, h: 210 }, scraps: [scrap, film] } as unknown as DeskScene;
  expect(scrapBox(sc)).toEqual([-32, 8, 217, 67]);
  expect(scrapBox(sc)).toBe(scrapBox(sc));
});

describe('the coarse picture of every scrap, for a zoom out', () => {
  it('none where the picture holds every scrap already', () => {
    const near = scene(10, 10, 100, 150);
    expect(farView(painted({ scene: near }), view())).toBeNull();
    expect(farView(painted({ scene: scene(0, 0, 0, 0) }), view())).toBeNull();
  });
  it('every scrap, at no more than 4 million device px, and never finer than the screen', () => {
    const f = farView(painted(), view())!;
    const box = scrapBox(WIDE), v = view();
    expect(f.region.x0).toBeLessThanOrEqual(v.x + box[0] * v.pxPerMm);
    expect(f.region.x0 + f.region.w).toBeGreaterThanOrEqual(v.x + box[2] * v.pxPerMm);
    expect(f.region.w * f.region.h * f.dpr * f.dpr).toBeLessThanOrEqual(4_000_000 + 1e-6);
    const small = scene(-150, -20, 200, 230), g = farView(painted({ scene: small }), view())!;
    expect(g.dpr).toBe(1.5);
  });
  it('covers any zoom out, moved and scaled as the desk is', () => {
    const p = painted(), f = farView(p, view())!, far: Painted = { scene: WIDE, view: view(), region: f.region };
    for (const k of [0.8, 0.3, 0.05]) {
      const now = view({ pxPerMm: 4 * k, x: 700 - 300 * k, y: 500 - 400 * k });
      expect(deskMove(p, now)!.covers).toBe(k > 0.9);
      expect(deskMove(far, now)!.covers).toBe(true);
      for (const mm of [-900, 0, 75, 900]) expect(seen(far, now, mm)).toBeCloseTo(now.x + mm * now.pxPerMm, 6);
    }
  });
});
