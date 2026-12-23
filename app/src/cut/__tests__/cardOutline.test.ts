/** The one outline of the card (CUT-190, CUT-191): nothing for a plain rectangle, a cut line for every shape, by the hand's skill. */
import { describe, expect, it } from 'vitest';
import { area, bounds, pointInRing, type Ring } from '../../geometry/polygon';
import { CARD_SHAPE_KINDS, CARD_SHAPE_VERSION, drawnShape, type CardShapeKind } from '../../model/cardShapes';
import { createProject } from '../../model/factory';
import { HINGE_EDGE, OPENING_VERSION, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../model/pages';
import type { CutToolId, Project } from '../../model/types';
import { Rng } from '../../util/random';
import { cardOutline, cardOutlineKey, stampEdge } from '../cardOutline';

const LEVELS = [0, 0.25, 0.5, 0.75, 1];
const card = (kind: CardShapeKind | null, skill = 0.5, edge: CutToolId | 'clean' = 'scissors'): Project => {
  const p = createProject({ styleId: 'cutglue' });
  p.id = 'the-card';
  p.background.edge = edge;
  p.pieceDefaults = { skill };
  if (kind) p.background.shape = { v: CARD_SHAPE_VERSION, kind };
  return p;
};
/** Mean distance (mm) from the points of `a` to the line `b`. */
const apart = (a: Ring, b: Ring, mm: number): number => {
  let sum = 0;
  for (const [x, y] of a) {
    let best = Infinity;
    for (let i = 0; i < b.length; i++) {
      const [ax, ay] = b[i], [bx, by] = b[(i + 1) % b.length], dx = bx - ax, dy = by - ay;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
    sum += best;
  }
  return sum / a.length / mm;
};

describe('a plain rectangle', () => {
  it('has no outline of its own, whatever machine or hand tool cut it: the shaders draw it as ever', () => {
    for (const edge of ['clean', 'scissors', 'knife', 'pinking', 'deckle'] as const) {
      expect(cardOutlineKey(card(null, 0.5, edge))).toBeNull();
      expect(cardOutline(card(null, 0.5, edge))).toBeNull();
    }
  });
});

describe('every shape', () => {
  it.each(CARD_SHAPE_KINDS)('%s: on the card, one piece, the same every time', (kind) => {
    const p = card(kind), { widthPx: W, heightPx: H, dpi } = p.canvas, o = cardOutline(p)!, b = bounds(o.rings);
    expect(o.shaped).toBe(true);
    expect(o.torn).toBe(false);
    expect(Math.min(b.minX, b.minY, W - b.maxX, H - b.maxY)).toBeGreaterThanOrEqual(0);
    const drawn = drawnShape(p.background.shape!, W, H, dpi / 25.4), want = area(drawn.rings[0]);
    expect(area(o.rings[0]) / want).toBeGreaterThan(0.93);
    expect(area(o.rings[0]) / want).toBeLessThan(1.05);
    // (its holes lie inside it)
    expect(o.rings).toHaveLength(1 + drawn.punched.length);
    for (const hole of o.rings.slice(1)) for (const [x, y] of hole) expect(pointInRing(x, y, o.rings[0])).toBe(true);
    cardOutline(card('circle', 0)), cardOutline(card('circle', 0.25)), cardOutline(card('circle', 1));
    expect(cardOutline(p)!.rings).toEqual(o.rings);
  });
});

describe('the hand', () => {
  it('a child’s heart is crooked, a God-like one is exact', () => {
    const off = LEVELS.map((skill) => {
      const p = card('heart', skill), { widthPx: W, heightPx: H, dpi } = p.canvas;
      return apart(cardOutline(p)!.rings[0], drawnShape(p.background.shape!, W, H, dpi / 25.4).rings[0], dpi / 25.4);
    });
    expect(off[4]).toBeLessThan(0.15);
    expect(off[0]).toBeGreaterThan(4 * off[4]);
    expect(off[0]).toBeGreaterThan(off[2]);
    expect(off[2]).toBeGreaterThan(off[4]);
  });

  it('another tool, hand, card or shape is another outline', () => {
    const base = card('heart'), keys = [base, card('heart', 0.25), card('heart', 0.5, 'torn'), card('star'), { ...base, id: 'another' }].map((p) => cardOutlineKey(p));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('a torn heart has a printed face that ends before the paper does', () => {
    const o = cardOutline(card('heart', 0.5, 'torn'))!;
    expect(o.torn).toBe(true);
    expect(o.front).toHaveLength(o.rings.length);
    expect(area(o.front[0])).toBeLessThan(area(o.rings[0]));
  });
});

describe('a torn card that opens', () => {
  const page = (fold: FoldKind, open: PageId): Project => ({ ...card(null, 0.5, 'torn'), opening: { v: OPENING_VERSION, fold, open, parked: {} } });
  for (const fold of ['side', 'top'] as const) it(`fold at the ${fold}: whole along the fold on every page, torn on the other three sides`, () => {
    for (const open of PAGE_IDS) {
      const p = page(fold, open), { widthPx: W, heightPx: H, dpi } = p.canvas, o = cardOutline(p)!, b = bounds(o.rings), mm = dpi / 25.4;
      const gap = { left: b.minX, top: b.minY, right: W - b.maxX, bottom: H - b.maxY }, hinge = HINGE_EDGE[fold][open];
      for (const side of ['left', 'top', 'right', 'bottom'] as const) {
        if (side === hinge) expect(gap[side], `${open} ${side}`).toBe(0);
        else expect(gap[side], `${open} ${side}`).toBeCloseTo(0.1 * mm, 3);
      }
      expect(!!o.behind).toBe(open === 'inside-left' || open === 'back');
      // (a page taken out of the card, for a picture, a print or a film, is the same paper)
      const alone = pageProject(page(fold, 'front'), open);
      expect(alone.opening).toBeUndefined();
      expect(cardOutline(alone)!.rings).toEqual(o.rings);
    }
  });

  it('both sides of a leaf are the same paper, and no two pages are mixed up', () => {
    const front = cardOutline(page('side', 'front'))!, W = front.widthPx, inside = cardOutline(page('side', 'inside-left'))!;
    expect(inside.rings[0]).toEqual(front.rings[0].map(([x, y]) => [W - x, y]));
    expect(inside.thin.filter((_, i) => i % 3 === 0)).toEqual(front.thin.filter((_, i) => i % 3 === 0).map((x) => W - x));
    expect(cardOutline(page('side', 'front'))!.rings).toEqual(front.rings);
    const keys = [card(null, 0.5, 'torn'), page('side', 'front'), page('side', 'inside-left'), page('top', 'front'), page('top', 'inside-left')].map(cardOutlineKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(cardOutlineKey(page('side', 'inside-right'))).toBe(keys[1]);
  });
});

describe('the stamp edge', () => {
  const W = 1500, H = 2100, MM = 300 / 25.4;
  /** Middle and depth of the bites along the top. */
  const bites = (skill: number, seed: number) => {
    const ring = stampEdge(W, H, MM, skill, new Rng(seed)), end = ring.findIndex(([x, y]) => x === W && y === 0), out: { x: number; deep: number }[] = [];
    let run: Ring = [];
    for (const q of [...ring.slice(1, end), [W, 0] as [number, number]]) {
      if (run.length && (q[0] - run[run.length - 1][0] > 0.12 * MM && q[1] < 0.35 * MM && run[run.length - 1][1] < 0.35 * MM)) {
        out.push({ x: (run[0][0] + run[run.length - 1][0]) / 2, deep: Math.max(...run.map((r) => r[1])) });
        run = [];
      }
      run.push(q);
    }
    return out;
  };
  const spread = (v: number[]): number => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m; };
  const steps = (b: { x: number }[]) => b.slice(1).map((q, i) => q.x - b[i].x);

  it('God-like: every hole alike, at the same distance', () => {
    const b = bites(1, 3);
    expect(b.length).toBeGreaterThan(12);
    expect(spread(steps(b))).toBeLessThan(0.01);
    expect(spread(b.map((q) => q.deep))).toBeLessThan(0.01);
  });

  it('a child: uneven in distance and in depth', () => {
    for (const seed of [1, 2, 3]) {
      const b = bites(0, seed);
      expect(spread(steps(b))).toBeGreaterThan(0.1);
      expect(spread(b.map((q) => q.deep))).toBeGreaterThan(0.1);
    }
  });

  it('never leaves the paper and keeps its four corners', () => {
    for (const skill of LEVELS) {
      const ring = stampEdge(W, H, MM, skill, new Rng(9)), b = bounds([ring]);
      expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([0, 0, W, H]);
      expect(area(ring)).toBeGreaterThan(0.94 * W * H);
    }
  });
});
