/**
 * Does a standing card stand? Paper does not balance: the weight of the two pages must lie well inside what they touch the table with,
 * in a photo (stand) and in 3D paper (the book's own pose, lifted to the table).
 */
import { describe, expect, it, vi } from 'vitest';
import { foldCard, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../model/pages';
import { createProject } from '../../../model/factory';
import type { CardShape } from '../../../model/cardShapes';
import type { Scene3D } from '../../../three/scene3d';
import { leafPanel, placedPages, putDown, type Map3, type V3 } from '../../../ui/pages/card3d/book';
import { bookFrom, nominalTarget, opened, reachOf } from '../../../ui/pages/card3d/folded';
import { stand, type FoldedCard, type Pages } from '../standing';

// The same outlines come again and again here, folded another way: each is cut once, and how far every spot lies from it is worked out once.
vi.mock('../../../cut/index', async (orig) => {
  const real = await orig<typeof import('../../../cut/index')>(), { keptAnswers } = await import('../../../util/__tests__/keptAnswers');
  return { ...real, cutPiece: keptAnswers(real.cutPiece) };
});
vi.mock('../../../geometry/edt', async (orig) => {
  const real = await orig<typeof import('../../../geometry/edt')>(), { keptAnswers } = await import('../../../util/__tests__/keptAnswers'), { finish } = await import('../../../util/steps');
  const known = keptAnswers((...a: Parameters<typeof real.sdfFromCoverageSteps>) => finish(real.sdfFromCoverageSteps(...a)), 30);
  return { ...real, *sdfFromCoverageSteps(...a: Parameters<typeof real.sdfFromCoverageSteps>) { return known(...a); } };
});

function folded(fold: FoldKind, shape: CardShape | null, id = 'stands', old = false) {
  const made = createProject({ styleId: 'cutglue' });
  made.id = id;
  if (old) delete made.leggedAs;
  made.background = { ...made.background, edge: 'scissors', ...(shape ? { shape } : {}) };
  const project = foldCard(made, fold);
  const of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, typeof project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
  return { project, card: { book: { ...bookFrom(of, fold, scenes, null), fine: true }, scenes, inputs: {} as FoldedCard['inputs'] } };
}

type P2 = [number, number];
/** Convex hull, counter-clockwise. */
function hull(points: P2[]): P2[] {
  const s = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P2[]): P2[] => list.reduce<P2[]>((out, p) => {
    while (out.length > 1) {
      const [a, b] = out.slice(-2);
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
      out.pop();
    }
    out.push(p);
    return out;
  }, []).slice(0, -1);
  return [...half(s), ...half([...s].reverse())];
}
/** How far inside what carries it the weight stands, mm; below 0: outside. */
function margin([x, y]: P2, on: P2[]): number {
  const h = hull(on);
  if (h.length < 3) return 0;
  return Math.min(...h.map((a, i) => { const b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l; }));
}

/** The weight of the card over its feet: every spot of both boards where `place` has it. */
function weighed({ book }: FoldedCard, place: Pages<Map3> | ((page: PageId) => Map3), canvasAxes: boolean) {
  const spots: V3[] = [], mass = [0, 0, 0];
  let area = 0;
  for (const page of ['front', 'back'] as const) {
    const at = (x: number, y: number): V3 => {
      const p: V3 = [0, 0, 0];
      (typeof place === 'function' ? place(page) : place[page])(x, canvasAxes ? -y : y, canvasAxes ? book.t : 0, 0, 0, 1, p, [0, 0, 0]);
      return p;
    };
    const rect = !book.rims, W = book.W, H = book.H;
    const m = rect ? { xy: [0, 0, W, 0, W, -H, 0, -H], index: [0, 1, 2, 0, 2, 3] } : leafPanel(book, page, { first: 0.4, round: 0, grow: 0.2, most: 2 })!;
    for (let i = 0; i < m.xy.length; i += 2) spots.push(at(m.xy[i], m.xy[i + 1]));
    for (let i = 0; i < m.index.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [m.xy[2 * m.index[i + k]], m.xy[2 * m.index[i + k] + 1]]);
      const s = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
      const g = at((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3);
      for (let k = 0; k < 3; k++) mass[k] += s * g[k];
      area += s;
    }
  }
  return { spots, weight: mass.map((v) => v / area) as V3 };
}
/** How broad a thing is where it is narrowest, mm: two tips are a line, and paper cannot stand on a line. */
const narrow = (h: P2[]): number => Math.min(...h.map((a, i) => { const b = h[(i + 1) % h.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return Math.max(...h.map(([x, y]) => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l)); }));
/** `touch`: a foot is what comes within so much of the lowest spot, mm (3D paper only lifts the card to the table: a hair more). */
function standsOn({ spots, weight }: { spots: V3[]; weight: V3 }, touch: number): { inside: number; broad: number } {
  const low = Math.min(...spots.map((p) => p[2])), on = spots.filter((p) => p[2] < low + touch).map((p): P2 => [p[0], p[1]]);
  return { inside: margin([weight[0], weight[1]], on), broad: on.length > 2 ? narrow(hull(on)) : 0 };
}
/** As poseBook leaves a card with feet. */
function settled({ book }: FoldedCard, on: { spots: V3[]; weight: V3 }): { spots: V3[]; weight: V3 } {
  if (!book.rests) return on;
  const [r, f, u] = putDown(on.spots), turn = (p: V3): V3 => [r, f, u].map((a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2]) as V3;
  return { spots: on.spots.map(turn), weight: turn(on.weight) };
}

const shape = (kind: CardShape['kind'], foot?: 1): CardShape => ({ v: 1, kind, ...(foot ? { foot } : {}) });
const CASES: [string, CardShape | null][] = [['a rectangle', null], ['a heart with a flat foot', shape('heart', 1)], ['a circle with a flat foot', shape('circle', 1)], ['an oval with a flat foot', shape('oval', 1)], ['a bauble with a flat foot', shape('bauble', 1)], ['a star', shape('star')]];

describe('a standing card stands', () => {
  for (const fold of ['side', 'top'] as const) for (const [name, s] of CASES) it(`${name}, ${fold} fold: the weight is inside what it stands on`, () => {
    const { card, project } = folded(fold, s);
    const theta = opened(reachOf(project, card.book), nominalTarget('standing', fold));
    for (const [view, on] of [['photo', standsOn(weighed(card, stand(project, card, { pose: 'standing' }, -2.5).place, true), 0.6)], ['3D paper', standsOn(settled(card, weighed(card, placedPages(card.book, { theta, lag: 0, stand: 1, flip: 0 }), false)), 2.5)]] as const) {
      expect(on.inside, view).toBeGreaterThan(0.5);
      expect(on.broad, view).toBeGreaterThan(10);
    }
  });
  // (of 200 card numbers 78 stood on two corners, or as good as, opening upwards, and 3 hearts on a foot too narrow: some of each)
  it.each([['top', null, [2, 6, 11, 17, 20, 23]], ['top', shape('star'), [6, 9]], ['side', shape('heart', 1), [15, 134, 174]]] as const)('whatever the card\'s own number is: %s fold, %o', (fold, s, ids) => {
    const seen = { photo: 0, before: 0 };
    for (const i of ids) for (const old of [false, true]) {
      const { card, project } = folded(fold, s, `card_${i}`, old), on = standsOn(weighed(card, stand(project, card, { pose: 'standing' }, -2.5).place, true), 0.6), firm = on.inside > 0.5 && on.broad > 10;
      if (old) { seen.before += firm ? 0 : 1; continue; }
      expect(firm, `card_${i}: ${JSON.stringify(on)}`).toBe(true);
      seen.photo++;
      const theta = opened(reachOf(project, card.book), nominalTarget('standing', fold)), three = standsOn(settled(card, weighed(card, placedPages(card.book, { theta, lag: 0, stand: 1, flip: 0 }), false)), 2.5);
      expect(three.inside > 0.5 && three.broad > 10, `3D paper, card_${i}: ${JSON.stringify(three)}`).toBe(true);
    }
    // (a card from before stands as it stood)
    expect(seen).toEqual({ photo: ids.length, before: ids.length });
  });
  it('all four corners of a tent are on the table, however crooked its fold', () => {
    for (const skill of [0, 0.25, 0.5, 1]) for (const i of [1, 2, 3]) {
      const made = folded('top', null, `card_${i}`), project = { ...made.project, pieceDefaults: { ...made.project.pieceDefaults, skill } };
      const of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, typeof project>;
      const card = { ...made.card, book: { ...bookFrom(of, 'top', made.card.scenes, null), fine: true } }, z = weighed(card, stand(project, card, { pose: 'standing' }, -2.5).place, true).spots.map((p) => p[2]).sort((a, b) => a - b);
      expect(z[3] - z[0], `skill ${skill}, card_${i}`).toBeLessThan(0.15);
      expect(z[4] - z[0]).toBeGreaterThan(100);
    }
  });
  it('a card without the mark has none of it', () => {
    const { card } = folded('top', null, 'card_2', true);
    expect([card.book.legs, card.book.rests]).toEqual([undefined, undefined]);
  });
  it('a pointed heart, as it was drawn before, has nothing but two tips', () => {
    const { card, project } = folded('side', shape('heart'));
    expect(standsOn(weighed(card, stand(project, card, { pose: 'standing' }, -2.5).place, true), 0.6).broad).toBeLessThan(3);
  });
});
