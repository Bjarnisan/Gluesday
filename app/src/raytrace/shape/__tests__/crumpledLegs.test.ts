/**
 * A crumpled card that opens upwards stands on both its legs (Project.leggedAs): creases bend its feet up and down and its fold is askew, so that
 * without giving way it hung with one corner some mm in the air. With sheets that were really crumpled (crumple/story.ts).
 */
import { beforeAll, expect, it, vi } from 'vitest';
import { encodeSheet } from '../../../crumple/format';
import { startBake, whenCreasesReady } from '../../../crumple/maps';
import { CREASE_MIME, type CardCrease } from '../../../crumple/record';
import { runStory } from '../../../crumple/story';
import type { CardShape } from '../../../model/cardShapes';
import { createProject } from '../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, type PageId } from '../../../model/pages';
import type { Project } from '../../../model/types';
import type { Scene3D } from '../../../three/scene3d';
import { leafPanel, placedPages, putDown, type Map3, type V3 } from '../../../ui/pages/card3d/book';
import { bookFrom, nominalTarget, opened, reachOf } from '../../../ui/pages/card3d/folded';
import { onItsLegs } from '../../../ui/pages/card3d/legs';
import { stand, type FoldedCard, type Pages } from '../standing';

// The same few shapes are crumpled by either sheet, in either view, with the mark and without: each is cut out once, and how far every spot lies from its
// outline is worked out once.
vi.mock('../../../cut/index', async (orig) => {
  const real = await orig<typeof import('../../../cut/index')>(), { keptAnswers } = await import('../../../util/__tests__/keptAnswers');
  return { ...real, cutPiece: keptAnswers(real.cutPiece) };
});
vi.mock('../../../geometry/edt', async (orig) => {
  const real = await orig<typeof import('../../../geometry/edt')>(), { keptAnswers } = await import('../../../util/__tests__/keptAnswers'), { finish } = await import('../../../util/steps');
  const known = keptAnswers((...a: Parameters<typeof real.sdfFromCoverageSteps>) => finish(real.sdfFromCoverageSteps(...a)), 30);
  return { ...real, *sdfFromCoverageSteps(...a: Parameters<typeof real.sdfFromCoverageSteps>) { return known(...a); } };
});

beforeAll(async () => {
  for (const seed of [11, 13]) {
    const r = runStory({ w: 127, h: 177.8, seed, step: 6, solid: () => 0 }, () => {});
    const bytes = encodeSheet({ ...r.sheet, w: 127, h: 177.8, z: r.z, off: r.off, peak: r.peak, rest: r.rest, core: { w: 1, h: 1, data: new Uint8Array(1) }, ruled: true });
    await startBake(`cr_legs_${seed}`, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }));
  }
  await whenCreasesReady();
}, 120000);

function tent(id: string, sheet: number, shape: CardShape | null, view: 'photo' | '3D paper', marked: boolean | 1): { project: Project; card: FoldedCard } {
  const made = createProject({ styleId: 'cutglue' });
  if (!marked) delete made.leggedAs;
  else if (marked === 1) made.leggedAs = 1;
  const crease: CardCrease = { v: 1, sheets: [`cr_legs_${sheet}`], relief: 1, at: {}, page: 'front' };
  const project = foldCard({ ...made, id, crease, background: { ...made.background, edge: 'scissors', ...(shape ? { shape } : {}) } }, 'top');
  const of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, Project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
  // (a photo has the creases closer to the fold: standing.ts RUN_MM)
  const book = view === 'photo' ? { ...bookFrom(of, 'top', scenes, null, undefined, 7), fine: true } : bookFrom(of, 'top', scenes, null);
  expect(book.crumple && !book.crumple.gentle).toBe(true);
  return { project, card: { book, scenes, inputs: {} as FoldedCard['inputs'] } };
}

/** How high the four ends of its feet are over the table, mm: the highest of them. */
function hangs({ project, card: { book: b }, card }: ReturnType<typeof tent>, view: 'photo' | '3D paper'): number {
  const at = view === 'photo' ? stand(project, card, { pose: 'standing' }, -2.5).place : null, now = b.crumple!;
  const posed = placedPages(b, { theta: opened(reachOf(project, b), nominalTarget('standing', 'top')), lag: 0, stand: 1, flip: 0 });
  const spots = (['front', 'back'] as const).flatMap((page) => {
    const m = b.rims && leafPanel(b, page, { first: 0.4, round: 0, grow: 0.2, most: 3 }), xy = m ? Array.from({ length: m.xy.length / 2 }, (_, i) => [m.xy[2 * i], m.xy[2 * i + 1]]) : Array.from({ length: 201 }, (_, i) => [(b.W * i) / 200, -b.H]), place: Map3 = at ? at[page] : posed(page);
    return xy.map(([x, y]) => {
      const p: V3 = [0, 0, 0], [h, dx, dy] = now.at[page](x, y);
      if (at) place(x, -y, b.t + now.ground[page](x, y), 0, 0, 1, p, [0, 0, 0]);
      else place(x + dx, y + dy, h, 0, 0, 1, p, [0, 0, 0]);
      return { p, end: (page === 'front' ? 0 : 2) + (x < b.W / 2 ? 0 : 1) };
    });
  });
  // (3D paper sets a card with feet down on them as poseBook does; one without the mark is only lifted)
  const up = at || !b.rests ? [0, 0, 1] : putDown(spots.map((s) => s.p))[2], z = spots.map(({ p }) => up[0] * p[0] + up[1] * p[1] + up[2] * p[2]), least = Math.min(...z);
  return Math.max(...[0, 1, 2, 3].map((e) => Math.min(...z.filter((_, i) => spots[i].end === e)) - least));
}

const star: CardShape = { v: 1, kind: 'star' }, heart: CardShape = { v: 1, kind: 'heart', foot: 1 };
it.each([['photo', null], ['3D paper', null], ['photo', star], ['3D paper', star], ['photo', heart], ['3D paper', heart]] as const)('in %s, %o', (view, shape) => {
  let worst = 0, before = 0;
  for (const sheet of [11, 13]) for (const id of ['card_2', 'card_5', 'card_11', 'card_14']) {
    worst = Math.max(worst, hangs(tent(id, sheet, shape, view, true), view));
    before = Math.max(before, hangs(tent(id, sheet, shape, view, false), view));
  }
  expect(before).toBeGreaterThan(3);
  expect(worst).toBeLessThan(shape ? 0.5 : 1.1);
}, 60000);

it.each(['photo', '3D paper'] as const)('in %s, a heart gives at its narrow foot, where a card of leggedAs 1 (kept as it is) hung by some mm', (view) => {
  const ids = ['card_1', 'card_9', 'card_12'], [now, was] = ([true, 1] as const).map((marked) => ids.map((id) => hangs(tent(id, 13, heart, view, marked), view)));
  for (const mm of was) expect(mm).toBeGreaterThan(4);
  for (const mm of now) expect(mm).toBeLessThan(0.4);
  // (and its leg is not wrung for it: no more than a few mm at the edge of its widest part)
  const { book: b } = tent('card_1', 13, heart, view, true).card, theta = nominalTarget('standing', 'top'), give = onItsLegs(b, b.legs!, theta, undefined);
  for (let y = 0; y <= 40; y += 5) expect(Math.abs(give('front', y, 0))).toBeLessThan(2.5);
}, 60000);
it('a tent as wide as its foot gives as it did', () => {
  const { book: b } = tent('card_2', 11, null, '3D paper', true).card;
  expect(b.foot).toBeUndefined();
});

it('a card from before stands as it stood', () => {
  const { book } = tent('card_2', 11, null, '3D paper', false).card;
  expect([book.legs, book.rests]).toEqual([undefined, undefined]);
});
