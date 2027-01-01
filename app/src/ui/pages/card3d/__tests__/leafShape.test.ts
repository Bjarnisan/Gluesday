/** A folded card with a shape (CUT-195): its four pages are one paper, on screen and in a photo, and it rests on the table. */
import { describe, expect, it, vi } from 'vitest';
import { CARD_SHAPE_VERSION, type CardShapeKind } from '../../../../model/cardShapes';
import { createProject } from '../../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../../model/pages';
import type { Project } from '../../../../model/types';
import { panel, stand, type FoldedCard } from '../../../../raytrace/shape/standing';
import type { Mesh3D, Scene3D } from '../../../../three/scene3d';
import { rimOf } from '../../../../three/scene3d/rim';
import { alongFold, behind, edgeIn, faceMid, fromFold, heldAt, LEAVES, middleOf, panelSpan, poseBook, type Book } from '../book';
import { bookFrom } from '../folded';
import { measure } from '../leafMesh';

// The same outlines come again and again here, folded another way: each is cut once, and how far every spot lies from it is worked out once.
vi.mock('../../../../cut/index', async (orig) => {
  const real = await orig<typeof import('../../../../cut/index')>(), { keptAnswers } = await import('../../../../util/__tests__/keptAnswers');
  return { ...real, cutPiece: keptAnswers(real.cutPiece) };
});
vi.mock('../../../../geometry/edt', async (orig) => {
  const real = await orig<typeof import('../../../../geometry/edt')>(), { keptAnswers } = await import('../../../../util/__tests__/keptAnswers'), { finish } = await import('../../../../util/steps');
  const known = keptAnswers((...a: Parameters<typeof real.sdfFromCoverageSteps>) => finish(real.sdfFromCoverageSteps(...a)), 30);
  return { ...real, *sdfFromCoverageSteps(...a: Parameters<typeof real.sdfFromCoverageSteps>) { return known(...a); } };
});

const KINDS: CardShapeKind[] = ['heart', 'star', 'bauble', 'tag', 'stamp'], FOLDS: FoldKind[] = ['side', 'top'];
function folded(kind: CardShapeKind, fold: FoldKind): { project: Project; book: Book } {
  const made = createProject({ styleId: 'cutglue' });
  made.id = 'opens';
  made.background.edge = 'scissors';
  made.background.shape = { v: CARD_SHAPE_VERSION, kind };
  const project = foldCard(made, fold), of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, Project>;
  const card = { id: 'card', kind: 'card', materialVersion: '', material: { picture: null } };
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [card], solids: [], inks: [], lights: [], camera: { target: [0, 0, 0] } }])) as unknown as Record<PageId, Scene3D>;
  return { project, book: bookFrom(of, fold, scenes, null) };
}
/** The same card, made once for all tests that only look at it. */
const cards = new Map<string, ReturnType<typeof folded>>();
const cardOf = (kind: CardShapeKind, fold: FoldKind): ReturnType<typeof folded> => {
  const key = `${kind} ${fold}`, c = cards.get(key) ?? folded(kind, fold);
  cards.set(key, c);
  return c;
};
/** Its panels as a photo has them: they hang on the card, not on how it stands. */
const panels = new Map<string, Mesh3D>();
const panelOf = (kind: CardShapeKind, fold: FoldKind, page: PageId): Mesh3D => {
  const key = `${kind} ${fold} ${page}`, m = panels.get(key) ?? panel({ ...cardOf(kind, fold).book, fine: true }, page);
  panels.set(key, m);
  return m;
};
/** Area of a face, mm². */
const areaOf = (m: Mesh3D): number => {
  const { start, count } = m.groups[0], p = m.position;
  let sum = 0;
  for (let i = start; i < start + count; i += 3) {
    const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]].map((k) => 3 * k), u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    sum += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return sum;
};
const paper = (b: Book, page: PageId): number => b.rims![page].rings.reduce((s, r, i) => { let a = 0; r.forEach((p, k) => { const q = r[(k + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; }); return s + (i ? -1 : 1) * Math.abs(a / 2); }, 0);

describe('the mesh of a panel', () => {
  it('its measure goes there and back', () => {
    for (const s of [{ first: 0.07, round: 0, grow: 0.14, most: 5 }, { first: 0.05, round: 1.2, grow: 0.25, most: 2.5 }]) {
      const m = measure(s);
      for (let d = 0, was = -1; d < 200; d += 0.37) { expect(m.from(m.to(d))).toBeCloseTo(d, 6); expect(m.to(d)).toBeGreaterThan(was); was = m.to(d); }
    }
  });
  for (const fold of FOLDS) it(`${fold} fold: has the outline of its page, on screen and in a photo, ends at the crease, and is walled in all round but there`, () => {
    for (const kind of KINDS) {
      const { book: b } = cardOf(kind, fold), again = folded(kind, fold).project;
      const flat = poseBook(b, { theta: Math.PI, lag: 0, stand: 0, flip: 0 }, 'k').scene.sheets.slice(0, LEAVES);
      PAGE_IDS.forEach((page) => {
        const m = panelOf(kind, fold, page), name = `${kind} ${page}`;
        expect(Math.abs(areaOf(m) / paper(b, page) - 1), name).toBeLessThan(0.03);
        expect(rimOf(pageProject(again, page))!.rings).toEqual(b.rims![page].rings);
        // the crease lies where the plain card has it
        const { edgeX } = panelSpan(b, page), hold = heldAt(b, page);
        expect(hold.reduce((s, [a, c]) => s + c - a, 0), name).toBeGreaterThan(12);
        let met = 0;
        for (let i = 0; i < m.groups[0].count; i++) {
          const k = 3 * m.index[i], x = m.position[k], y = m.position[k + 1], along = alongFold(b, page, x, y), s = fromFold(b, page, x, y), crease = Math.abs(edgeX(along) - (page === 'inside-left' || (page === 'back' && fold === 'side') ? (fold === 'side' ? b.W : b.H) : 0));
          if (s < crease + 0.03 && hold.some(([a, c]) => -along > a - 0.1 && -along < c + 0.1)) met++;
        }
        expect(met, name).toBeGreaterThan(4);
      });
      // both sides of a panel are one paper: what is in one is behind it in the other
      const [x, y] = middleOf(b, 'front'), [u, v] = behind(b, 'front', x, y), [mu, mv] = middleOf(b, 'inside-left');
      expect(Math.hypot(u - mu, v - mv)).toBeLessThan(1e-6);
      for (const s of flat) {
        expect(s.mesh.edgeMm!.every((d) => d >= 0)).toBe(true);
        expect(Math.min(...s.mesh.index)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...s.mesh.index)).toBeLessThan(s.mesh.position.length / 3);
      }
    }
  }, 120000);
});

describe('a card with a shape, posed', () => {
  for (const fold of FOLDS) it(`${fold} fold: stands on the table, with its outer edge where a hand finds it`, () => {
    for (const kind of KINDS) {
      const { book: b } = cardOf(kind, fold), pose = { theta: 1.4, lag: 0, stand: 1, flip: 0 }, posed = poseBook(b, pose, 'k');
      let low = Infinity;
      for (const s of posed.scene.sheets.slice(0, LEAVES)) for (let i = 2; i < s.mesh.position.length; i += 3) low = Math.min(low, s.mesh.position[i]);
      expect(low).toBeGreaterThan(-0.05);
      expect(low).toBeLessThan(0.05);
      edgeIn(b, pose).forEach((p, i) => p.forEach((v, k) => expect(Math.abs(v - posed.edge[i][k]), `${kind} ${i}`).toBeLessThan(1)));
      expect(faceMid(b)).toBeGreaterThan(0);
    }
  }, 120000);
  for (const fold of FOLDS) it(`${fold} fold, in a photo: nothing goes through the table, and its whole outline is what has to be in the picture`, () => {
    for (const kind of KINDS) for (const pose of ['standing', 'open', 'closed'] as const) {
      const { project, book } = cardOf(kind, fold), card = { book: { ...book, fine: true }, scenes: book.pages, inputs: {} } as unknown as FoldedCard, at = stand(project, card, { pose }, -2.5);
      let low = Infinity;
      // (the extremes of every placed point, checked once below: the same limits as one check per point, and a NaN still fails)
      const least = [Infinity, Infinity], most = [-Infinity, -Infinity];
      for (const page of PAGE_IDS) {
        const m = panelOf(kind, fold, page), p: [number, number, number] = [0, 0, 0];
        for (let i = 0; i < m.position.length; i += 3) {
          at.place[page](m.position[i], -m.position[i + 1], m.position[i + 2], 0, 0, 1, p, [0, 0, 0]);
          low = Math.min(low, p[2]);
          for (const k of [0, 1]) { least[k] = Math.min(least[k], p[k]); most[k] = Math.max(most[k], p[k]); }
        }
      }
      for (const [k, size] of [[0, at.w], [1, at.h]] as const) { expect(least[k], `${kind} ${pose}`).toBeGreaterThan(-0.5); expect(most[k], `${kind} ${pose}`).toBeLessThan(size + 0.5); }
      expect(low, `${kind} ${pose}`).toBeGreaterThan(-0.049 - 0.06);
      expect(low, `${kind} ${pose}`).toBeLessThan(-0.049 + 0.06);
      expect(at.points.length).toBeGreaterThan(20);
    }
  }, 240000);
});
