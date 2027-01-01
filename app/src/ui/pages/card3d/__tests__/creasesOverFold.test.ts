/**
 * The creases of a crumpled card that folds, in 3D paper (Project.creasedAs): they run up to the fold and over it, and both panels still meet there.
 * With sheets that were really crumpled (crumple/story.ts).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { encodeSheet } from '../../../../crumple/format';
import { startBake, whenCreasesReady } from '../../../../crumple/maps';
import { CREASE_MIME } from '../../../../crumple/record';
import { runStory } from '../../../../crumple/story';
import { createProject } from '../../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../../model/pages';
import type { Project } from '../../../../model/types';
import type { Scene3D } from '../../../../three/scene3d';
import { bookSize, onPage, panelSpan, placedPages, type Book, type Pose, type V3 } from '../book';
import { bookFrom } from '../folded';

beforeAll(async () => {
  const r = runStory({ w: 127, h: 177.8, seed: 11, step: 6, solid: () => 0 }, () => {});
  const bytes = encodeSheet({ ...r.sheet, w: 127, h: 177.8, z: r.z, off: r.off, peak: r.peak, rest: r.rest, core: { w: 1, h: 1, data: new Uint8Array(1) }, ruled: true });
  await startBake('cr_over_11', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }));
  await whenCreasesReady();
}, 120000);

function bookOf(fold: FoldKind, marked: boolean, creased = true): Book {
  const made = createProject({ styleId: 'cutglue' });
  if (!marked) delete made.creasedAs;
  const project = foldCard({ ...made, id: 'p_overfold', ...(creased ? { crease: { v: 1, sheets: ['cr_over_11'], relief: 1, at: {}, page: 'front' } } : {}), background: { ...made.background, edge: 'scissors' } } as Project, fold);
  const of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, Project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Record<PageId, Scene3D>;
  return bookFrom(of, fold, scenes, null);
}
const POSES: Record<string, Pose> = { shut: { theta: 0.06, lag: 0, stand: 0, flip: 0 }, standing: { theta: 1.5, lag: 0, stand: 1, flip: 0 }, open: { theta: Math.PI, lag: 0, stand: 0, flip: 0 } };

/** A line down a page, `s` mm from the crease: where its face is, and which way it looks. */
function line(b: Book, pose: Pose, page: PageId, s: number): { p: V3; n: V3 }[] {
  const { Hc } = bookSize(b), { edgeX, outerX } = panelSpan(b, page), local = onPage(b, page), place = placedPages(b, pose)(page), now = b.crumple?.at[page];
  return Array.from({ length: 161 }, (_, i) => {
    const y = -4 - ((Hc - 8) * i) / 160, x = edgeX(y) + Math.sign(outerX - edgeX(y)) * s, [u, v] = local(x, y), [h, dx, dy] = now ? now(u, v) : [0, 0, 0], p: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
    place(u + dx, v + dy, h, 0, 0, 1, p, n);
    return { p, n };
  });
}
/** How much a line goes up and down against that of a smooth card, mm (its spread). */
function relief(b: Book, pose: Pose, page: PageId, s: number, smooth: Book): number {
  const a = line(b, pose, page, s), c = line(smooth, pose, page, s), d = a.map(({ p }, i) => [0, 1, 2].reduce((sum, k) => sum + (p[k] - c[i].p[k]) * c[i].n[k], 0)), mean = d.reduce((x, y) => x + y) / d.length;
  return Math.sqrt(d.reduce((x, y) => x + (y - mean) ** 2, 0) / d.length);
}

describe.each(['side', 'top'] as const)('%s fold', (fold) => {
  let now: Book, was: Book, smooth: Book;
  beforeAll(() => { now = bookOf(fold, true); was = bookOf(fold, false); smooth = { ...was, crumple: undefined, bend: undefined }; });

  it.each(Object.keys(POSES))('%s: the creases run up to the fold, and over it', (name) => {
    const at = (b: Book, s: number): number => relief(b, POSES[name], 'front', s, smooth), far = at(now, 25);
    expect(far).toBeGreaterThan(1);
    // (before they had nearly run out here)
    expect(at(was, 6)).toBeLessThan(0.4 * far);
    expect(at(now, 6)).toBeGreaterThan(0.55 * far);
    expect(at(now, 6)).toBeGreaterThan(2 * at(was, 6));
    // (lying open, a ridge of the one panel pulls the fold up and one of the other down: there it stays as straight as in a photo)
    if (name !== 'open') expect(at(now, 0.3)).toBeGreaterThan(3 * at(was, 0.3));
  });
  it.each(Object.keys(POSES))('%s: no gap between the panels, and no step where the fold begins to give', (name) => {
    const gap = (b: Book, one: PageId, two: PageId): number => Math.max(...line(b, POSES[name], one, 0).map(({ p }, i) => Math.hypot(...p.map((v, k) => v - line(b, POSES[name], two, 0)[i].p[k]))));
    for (const [one, two] of [['front', 'back'], ['inside-left', 'inside-right']] as const) expect(gap(now, one, two), `${one} and ${two}`).toBeLessThan(gap(was, one, two) + 0.05);
    for (const page of PAGE_IDS) for (let s = 0.5; s < 9; s += 0.5) {
      const a = line(now, POSES[name], page, s), c = line(now, POSES[name], page, s + 0.5);
      for (let i = 0; i < a.length; i += 4) expect(Math.hypot(...a[i].p.map((v, k) => v - c[i].p[k])), `${page} ${s}`).toBeLessThan(1.6);
    }
  });
  it('the face looks where it leans: its normal stands on the line down the page', () => {
    for (const page of PAGE_IDS) {
      const l = line(now, POSES.standing, page, 1.5), off: number[] = [];
      for (let i = 1; i + 1 < l.length; i++) {
        const t = l[i + 1].p.map((v, k) => v - l[i - 1].p[k]), len = Math.hypot(...t);
        expect(Math.hypot(...l[i].n)).toBeCloseTo(1, 3);
        off.push(Math.abs(t[0] * l[i].n[0] + t[1] * l[i].n[1] + t[2] * l[i].n[2]) / len);
      }
      off.sort((a, b) => a - b);
      expect(off[Math.floor(0.9 * off.length)], page).toBeLessThan(0.16);
    }
  });
});

it('a card saved before keeps its creases as they were: run out over 20 mm', () => {
  const b = bookOf('side', false);
  expect([b.crumple!.through, b.crumple!.runMm, b.crumple!.crease]).toEqual([undefined, 20, undefined]);
});
