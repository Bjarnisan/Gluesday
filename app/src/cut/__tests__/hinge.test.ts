/** A card with a shape that opens (CUT-195): one paper for its four pages, with a straight stretch at the fold that holds it together. */
import { describe, expect, it } from 'vitest';
import { bounds, signedArea, type Ring } from '../../geometry/polygon';
import { CARD_SHAPE_KINDS, CARD_SHAPE_VERSION, leafOf, type CardShapeKind } from '../../model/cardShapes';
import { createProject } from '../../model/factory';
import { flattenCard, foldCard, PAGE_IDS, pageProject, switchPage, type FoldKind, type PageId } from '../../model/pages';
import type { CutToolId, Project } from '../../model/types';
import { cardOutline, cardOutlineKey } from '../cardOutline';
import { atHinge, chordAt, unfolded } from '../hinge';

const FOLDS: FoldKind[] = ['side', 'top'];
const card = (kind: CardShapeKind, fold: FoldKind | null, skill = 1, edge: CutToolId | 'clean' = 'clean', size?: [number, number]): Project => {
  const p = createProject({ styleId: 'cutglue' });
  p.id = 'the-card';
  p.background.edge = edge;
  p.pieceDefaults = { skill };
  p.background.shape = { v: CARD_SHAPE_VERSION, kind };
  if (size) p.canvas = { ...p.canvas, widthPx: size[0], heightPx: size[1] };
  return fold ? foldCard(p, fold) : p;
};
const pageAlone = (p: Project): Project => { const q = { ...p }; delete q.opening; return q; };
/** The outline of a page alone. It is the same for a card that opens at the side and one that opens at the top (the same key), so it is cut once. */
const alone = new Map<string, Ring>();
const outlineAlone = (p: Project): Ring => {
  const q = pageAlone(p), key = cardOutlineKey(q)!, r = alone.get(key) ?? cardOutline(q)!.rings[0];
  alone.set(key, r);
  return r;
};
/** How much of the outline runs along the fold (front: x = 0, or y = 0), mm. */
const held = (r: Ring, fold: FoldKind, mm: number): number => {
  const k = fold === 'side' ? 0 : 1;
  return r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return Math.abs(p[k]) < 1e-6 && Math.abs(q[k]) < 1e-6 ? s + Math.abs(p[1 - k] - q[1 - k]) : s; }, 0) / mm;
};

describe('the front of a card that opens', () => {
  it('has one straight stretch at the fold, long enough to hold, for every shape, tool and size', () => {
    for (const size of [undefined, [2100, 1500], [1500, 1500]] as const)
      for (const kind of CARD_SHAPE_KINDS) for (const fold of FOLDS) for (const edge of ['clean', 'scissors', 'torn'] as const) {
        const p = card(kind, fold, 0.5, edge, size ? [...size] : undefined), o = cardOutline(p)!, mm = o.pxPerMm, { widthPx: W, heightPx: H } = p.canvas, b = bounds([o.rings[0]]), name = `${kind} ${fold} ${edge} ${W}x${H}`;
        expect(held(o.rings[0], fold, mm), name).toBeGreaterThan(12);
        for (const r of o.rings) for (const [x, y] of r) if (!(x >= -1e-6 && y >= -1e-6 && x <= W + 1e-6 && y <= H + 1e-6)) expect.fail(`${name}: ${x}, ${y}`);
        // what goes over the fold is not missed much: across, it is nearly as large as on a card that does not open
        const a = bounds([outlineAlone(p)]);
        expect((fold === 'side' ? b.maxX / (a.maxX - a.minX) : b.maxY / (a.maxY - a.minY)), name).toBeGreaterThan(0.68);
      }
  }, 240000);
  it('leaves a single card as it was', () => {
    for (const kind of CARD_SHAPE_KINDS) {
      const single = card(kind, null, 0.5, 'scissors'), again = flattenCard(foldCard(single, 'side'));
      expect(leafOf(again)).toBeNull();
      expect(cardOutlineKey(again)).toBe(cardOutlineKey(single));
      expect(again.background.shape).toEqual(single.background.shape);
    }
  });
  it('has no bites of the punch along its fold', () => {
    const o = cardOutline(card('stamp', 'side'))!, r = o.rings[0];
    expect(held(r, 'side', o.pxPerMm)).toBeCloseTo(o.heightPx / o.pxPerMm, 3);
  });
});

describe('its other pages', () => {
  it('are the same paper seen from the other side, and the page alone is the page in the card', () => {
    for (const fold of FOLDS) {
      const p = card('heart', fold, 0.2, 'scissors'), { widthPx: W, heightPx: H } = p.canvas, front = cardOutline(pageProject(p, 'front'))!;
      const over: Record<PageId, (q: readonly [number, number]) => [number, number]> = {
        front: ([x, y]) => [x, y], 'inside-right': ([x, y]) => [x, y], back: ([x, y]) => [W - x, y], 'inside-left': ([x, y]) => (fold === 'top' ? [x, H - y] : [W - x, y]),
      };
      for (const page of PAGE_IDS) {
        const alone = cardOutline(pageProject(p, page))!, there = cardOutline(switchPage(p, page))!;
        expect(alone.rings, `${fold} ${page}`).toEqual(front.rings.map((r) => r.map(over[page])));
        expect(there.rings).toEqual(alone.rings);
      }
    }
  });
  it('never tell a file how they were folded', () => {
    const p = pageProject(card('heart', 'top'), 'back');
    expect(p.background.shape!.leaf).toEqual({ fold: 'top', page: 'back' });
    expect(card('heart', 'top').background.shape!.leaf).toBeUndefined();
  });
});

describe('cutting off at the fold', () => {
  const none = { front: [], thin: [] };
  it('keeps the largest piece when the fold runs through several', () => {
    // a comb with two teeth over the fold: joined further in, so it stays one piece with two stretches at the fold
    const comb: Ring = [[-10, 0], [50, 0], [50, 60], [-10, 60], [-10, 40], [10, 40], [10, 20], [-10, 20]];
    const [r] = atHinge({ rings: [comb], ...none }, 'side').rings;
    expect(held(r, 'side', 1)).toBeCloseTo(40);
    expect(Math.abs(signedArea(r))).toBeCloseTo(50 * 60 - 10 * 20);
    // two that only hang together beyond it
    const fork: Ring = [[-10, 0], [50, 0], [50, 40], [0.5, 40], [0.5, 39], [-5, 39], [-5, 50], [30, 50], [30, 60], [-10, 60]];
    const [big] = atHinge({ rings: [fork], ...none }, 'side').rings;
    expect(bounds([big]).maxY).toBeLessThanOrEqual(40);
  });
  it('unfolds into one outline that does not run along the fold', () => {
    const half: Ring = [[0, 10], [20, 0], [20, 40], [0, 30]], [all, ...more] = unfolded([half], 'side');
    expect(more).toHaveLength(0);
    expect(Math.abs(signedArea(all))).toBeCloseTo(2 * Math.abs(signedArea(half)));
    expect(bounds([all])).toMatchObject({ minX: -20, maxX: 20, minY: 0, maxY: 40 });
    // two stretches at the fold: what is between them is a hole in the unfolded card; and every hole is there twice
    const comb: Ring = [[0, 0], [50, 0], [50, 60], [0, 60], [0, 40], [10, 40], [10, 20], [0, 20]], hole: Ring = [[30, 10], [30, 15], [35, 15], [35, 10]];
    const rings = unfolded([comb, hole], 'side').map((r) => Math.round(Math.abs(signedArea(r)))).sort((a, b) => b - a);
    expect(rings).toEqual([6000, 400, 25, 25]);
    for (const fold of FOLDS) for (const kind of CARD_SHAPE_KINDS) {
      const o = cardOutline(card(kind, fold, 0.3, 'scissors'))!, sum = unfolded([o.rings[0]], fold);
      // (a heart hangs by its two halves with the notch open between them, a house by its roof and its chimney)
      const notch = (kind === 'heart' || kind === 'house') && fold === 'top', areas = sum.map((r) => Math.abs(signedArea(r))).sort((a, b) => b - a);
      expect(sum, `${kind} ${fold}`).toHaveLength(notch ? 2 : 1);
      expect((areas[0] - (areas[1] ?? 0)) / Math.abs(signedArea(o.rings[0])), `${kind} ${fold}`).toBeCloseTo(2, 4);
    }
  });
  it('is never uneven along the fold, however the hand strays', () => {
    for (const fold of FOLDS) for (const kind of CARD_SHAPE_KINDS) for (const skill of [0, 0.3, 0.6, 1]) {
      const o = cardOutline(card(kind, fold, skill, 'scissors'))!, k = fold === 'side' ? 0 : 1, mm = 1 / o.pxPerMm;
      // how far each stretch of the outline goes away from the fold before it comes back: a wave along it would be a shallow one
      const r = o.rings[0], first = r.findIndex((p) => p[k] < 1e-6), deep: number[] = [];
      let most = 0;
      for (let i = 1; i <= r.length; i++) {
        const d = r[(first + i) % r.length][k];
        if (d < 1e-6 && most) deep.push(most * mm);
        most = d < 1e-6 ? 0 : Math.max(most, d);
      }
      expect(deep.length, `${kind} ${fold} ${skill}`).toBeGreaterThan(0);
      expect(Math.min(...deep), `${kind} ${fold} ${skill}`).toBeGreaterThan(8);
    }
  });
  it('fills a hole that the fold runs through, and keeps one beside it', () => {
    const square: Ring = [[-10, 0], [50, 0], [50, 50], [-10, 50]], hole = (x: number): Ring => [[x, 10], [x, 20], [x + 10, 20], [x + 10, 10]];
    expect(atHinge({ rings: [square, hole(-5), hole(20)], ...none }, 'side').rings).toHaveLength(2);
  });
  it('finds the longest stretch of a line on the paper', () => {
    expect(chordAt([[[0, 0], [10, 0], [10, 30], [0, 30]], [[4, 5], [4, 10], [6, 10], [6, 5]]], 5)).toBeCloseTo(20);
  });
});
