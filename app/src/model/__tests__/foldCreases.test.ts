/** A crease on a folding card goes on over the fold: the same crease on the page across it, and the two panels stay joined there (CUT-227, Pinch.across). */
import { describe, expect, it } from 'vitest';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { normalizeProject } from '../../project/zip';
import { cardPinches } from '../../sheet/card';
import { placedPages, runOut, type Map3, type V3 } from '../../ui/pages/card3d/book';
import { bookFrom, nominalTarget, opened, pageSize, reachOf } from '../../ui/pages/card3d/folded';
import type { Scene3D } from '../../three/scene3d';
import { createProject } from '../factory';
import { creasesDrawn, flattenCard, foldCard, HINGE_EDGE, OTHER_FACE, PAGE_IDS, pageProject, switchPage, type FoldKind, type PageId } from '../pages';
import type { Pinch, Pinches } from '../pinches';
import type { Project } from '../types';

const ACROSS: Record<PageId, PageId> = { front: 'back', back: 'front', 'inside-left': 'inside-right', 'inside-right': 'inside-left' };
/** A slanting crease on `page`, from edge to edge as the tool makes one (12 mm past each), that comes to the fold about in its middle. */
function card(fold: FoldKind, page: PageId, across = true, skill = 0.5): { p: Project; W: number; H: number } {
  const made = createProject({ dpi: 100 }), p = switchPage(foldCard({ ...made, id: 'crossed' }, fold), page), { widthPx: W, heightPx: H } = p.canvas, past = 12 * (100 / 25.4), edge = HINGE_EDGE[fold][page];
  const up = edge === 'top' || edge === 'bottom', to = up ? H : W, at = (far: number): [number, number] => { const side = up ? W * (0.45 + 0.2 * (far / to)) : H * (0.45 + 0.2 * (far / to)); return edge === 'left' ? [far, side] : edge === 'right' ? [W - far, side] : edge === 'top' ? [side, far] : [side, H - far]; };
  const [a, b] = [at(-past), at(to + past)];
  const list: Pinch[] = [{ kind: 'crease', x: a[0], y: a[1], x2: b[0], y2: b[1], much: 0.6, skill, n: 5, ...(across ? { across: 1 } : {}) }];
  return { p: switchPage({ ...p, pinches: { v: 1, list } }, 'front'), ...pageSize(p) };
}
const FOLDS = ['side', 'top'] as const;
const every = FOLDS.flatMap((fold) => PAGE_IDS.map((page) => [fold, page] as const));
/** A spot `s` mm from the fold, `v` of the way along it as the page `on` has it; and the same spot of the sheet as the page across has it, beyond its own edge. */
function spot(fold: FoldKind, page: PageId, s: number, v: number, W: number, H: number): [number, number] {
  const e = HINGE_EDGE[fold][page];
  return e === 'left' ? [s, v * H] : e === 'right' ? [W - s, v * H] : e === 'top' ? [v * W, s] : [v * W, H - s];
}

describe('the crease on the page across the fold', () => {
  it.each(every)('%s fold, from the %s: the same height and the same broken fibres at the fold, gone some cm further on', (fold, page) => {
    const { p, W, H } = card(fold, page), to = ACROSS[page], here = cardPinches(pageProject(p, page))!, there = cardPinches(pageProject(p, to))!;
    const half = HINGE_EDGE[fold][page] === HINGE_EDGE[fold][to]; // (turned half round there: along the fold from the other end)
    let high = 0, far = 0;
    for (let v = 0.02; v < 1; v += 0.004) {
      const a = spot(fold, page, 0, v, W, H), b = spot(fold, to, 0, half ? 1 - v : v, W, H);
      expect(there.z(...b)).toBeCloseTo(here.z(...a), 6);
      high = Math.max(high, here.z(...a));
      far = Math.max(far, there.z(...spot(fold, to, 14, half ? 1 - v : v, W, H)));
      expect(there.z(...spot(fold, to, 45, v, W, H))).toBe(0);
    }
    expect(high).toBeGreaterThan(0.5);
    expect(far).toBeGreaterThan(0.3 * high);
    // nothing on the other side of the sheet: there it is only the back of this one
    expect(cardPinches(pageProject(p, OTHER_FACE[page]))).toBeNull();
  });

  it('is the same on the page being worked on, on its own crease nothing changes but its end, and nothing of it is saved', () => {
    const { p, W } = card('side', 'front'), back = switchPage(p, 'back');
    expect(creasesDrawn(back).pinches).toEqual(pageProject(p, 'back').pinches);
    expect(creasesDrawn(back).pinches).toBe(creasesDrawn({ ...back, name: 'other' }).pinches);
    expect(back.pinches).toBeUndefined();
    const own = cardPinches({ ...p, opening: undefined })!, drawn = cardPinches(pageProject(p, 'front'))!;
    for (let x = 6; x < W; x += 3) for (let y = 0; y < 170; y += 2.5) expect(drawn.z(x, y)).toBeCloseTo(own.z(x, y), 9);
    expect(flattenCard(p).pinches).toEqual(p.pinches);
    expect(JSON.stringify(normalizeProject(JSON.parse(JSON.stringify(pageProject(p, 'back')))).pinches)).not.toContain('"on"');
  });

  it('a crease that does not come to the fold stays on its page, and so does one placed before', () => {
    const { p } = card('side', 'front'), old = card('side', 'front', false).p, one = p.pinches!.list[0], put = (q: Partial<Pinch>): Project => ({ ...p, pinches: { v: 1, list: [{ ...one, ...q }] } });
    for (const q of [old, put({ x: 40 }), put({ x: 60, y: -50, x2: 70, y2: 800 }), put({ y: -900, y2: 300 })]) {
      expect(pageProject(q, 'back').pinches).toBeUndefined();
      expect(pageProject(q, 'front').pinches).toBe(q.pinches);
    }
    const again = normalizeProject(JSON.parse(JSON.stringify(old)));
    expect(again.pinches as Pinches).toEqual(old.pinches);
    expect(olderLook(again).items.map((i) => i.id)).toContain('creases');
    expect(pageProject(toNewestLook(again), 'back').pinches).toBeDefined();
    expect(olderLook(toNewestLook(again)).items.map((i) => i.id)).not.toContain('creases');
  });
});

describe('the folded card', () => {
  const NONE = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Record<PageId, Scene3D>;
  const book = (p: Project, fold: FoldKind) => bookFrom(Object.fromEntries(PAGE_IDS.map((q) => [q, pageProject(p, q)])) as Record<PageId, Project>, fold, NONE, null);
  it.each(every)('%s fold, a crease on the %s: its panels stay joined at the fold in every pose, with the crease going over it', (fold, page) => {
    const { p, W, H } = card(fold, page), b = book(p, fold), flat = book({ ...card(fold, page).p, pinches: undefined, opening: { ...p.opening!, parked: {} } }, fold);
    for (const [pose, theta, stand] of [['standing', nominalTarget('standing', fold), 1], ['open', Math.PI, 0], ['half', 2, 0], ['shut', 0, 0]] as const) {
      const at = (q: typeof b) => placedPages(q, { theta: opened(reachOf(p, b), theta), lag: 0, stand, flip: 0 }), now = at(b), was = at(flat);
      let gap = 0, out = 0;
      for (let v = 0.03; v < 0.98; v += 0.01) {
        const to = ACROSS[page], half = HINGE_EDGE[fold][page] === HINGE_EDGE[fold][to];
        const place = (q: (page: PageId) => Map3, from: typeof b, on: PageId, w: number): V3 => {
          // (the fold itself, which runs a little askew over the page's edge)
          let s = 0;
          for (let i = 0; i < 4; i++) { const [x, y] = spot(fold, on, s, w, W, H); s -= runOut(from, on, x, -y, from.crease); }
          const [x, y] = spot(fold, on, s, w, W, H), r: V3 = [0, 0, 0];
          q(on)(x, -y, from.dents?.[on]?.z(x, -y) ?? 0, 0, 0, 1, r, [0, 0, 0]);
          return r;
        };
        const [A, B, C, D] = [place(now, b, page, v), place(now, b, to, half ? 1 - v : v), place(was, flat, page, v), place(was, flat, to, half ? 1 - v : v)];
        const apart = (m: V3, n: V3): number => Math.hypot(m[0] - n[0], m[1] - n[1], m[2] - n[2]);
        gap = Math.max(gap, apart(A, B) - apart(C, D));
        out = Math.max(out, apart(A, C));
      }
      expect(gap, pose).toBeLessThan(0.02);
      if (pose !== 'shut') expect(out, pose).toBeGreaterThan(0.4);
    }
  });
});
