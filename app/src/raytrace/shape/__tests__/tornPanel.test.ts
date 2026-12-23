/** A torn card that opens, in a photo: the two pages of a leaf are one torn sheet. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../model/pages';
import type { Scene3D } from '../../../three/scene3d';
import { asDrawn, leafPanel, type Book } from '../../../ui/pages/card3d/book';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { tearBand } from '../bare';
import { panel, panelTear, type Pages } from '../standing';

function torn(fold: FoldKind): Book {
  const made = createProject({ styleId: 'cutglue' });
  made.id = 'torn-and-folded';
  // (small, and one leaf at a time below: the mesh on a band is fine)
  const px = (mm: number): number => Math.round((mm * made.canvas.dpi) / 25.4);
  made.canvas = { ...made.canvas, widthPx: px(20), heightPx: px(25) };
  made.background = { ...made.background, edge: 'torn' };
  const project = foldCard(made, fold), of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, typeof project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
  return { ...bookFrom(of, fold, scenes, null), fine: true, crease: { off: 0.8, skew: 0.01 } };
}

describe('a torn card that opens, in a photo', () => {
  for (const fold of ['side', 'top'] as const) for (const leaf of [['front', 'inside-left'], ['inside-right', 'back']] as const) it(`${fold} fold, ${leaf[0]} leaf: a pale, thin band at the edge, none along the fold, and the two pages of a leaf never meet`, () => {
    const b = torn(fold);
    let banded = 0;
    for (const page of leaf) {
      const m = panel(b, page, 7), P = m.position, lines = panelTear(b, page)!, seen = new Set<number>(m.index.subarray(0, m.groups[0].count));
      let band = 0, deepest = b.t, least = Infinity, most = 0, off = 0, atFold = 0;
      for (const i of seen) {
        const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], [ox, oy] = asDrawn(b, page, x, y);
        least = Math.min(least, z);
        most = Math.max(most, z);
        const s = fold === 'top' ? (page === 'inside-left' ? b.H + oy : -oy) : page === 'inside-left' || page === 'back' ? b.W - ox : ox;
        const q = tearBand(lines, x, y), bare = q.front < 0 && q.gap > 0.05 && q.back < 0.5, across = fold === 'side' ? Math.min(-y, b.H + y) : Math.min(x, b.W - x);
        if (bare) { band++; deepest = Math.min(deepest, z); }
        // (away from the two ends of the fold)
        if (s < 0.9 && across > 6) { atFold++; if (bare || Math.abs(z - b.t) > 1e-5) off++; }
      }
      expect(least).toBeGreaterThanOrEqual(0);
      expect(most).toBeLessThan(1.2 * b.t);
      expect(atFold).toBeGreaterThan(20);
      expect(off, `${page}: whole along the fold`).toBe(0);
      if (band > 50) { banded++; expect(deepest, page).toBeLessThan(0.6 * b.t); }
      if (!m.groups[2].count) continue;
      // every wall goes from the one page down to the other: thin at a tear, never turned over
      let thin = Infinity, low = Infinity;
      for (let i = P.length / 3 - (2 * m.groups[2].count) / 3; i < P.length / 3; i += 4) {
        thin = Math.min(thin, P[3 * i + 2] - P[3 * i + 5]);
        low = Math.min(low, P[3 * i + 5]);
      }
      expect(thin, page).toBeGreaterThan(0.02 * b.t);
      expect(thin, page).toBeLessThan(0.7 * b.t);
      expect(low, page).toBeGreaterThan(-0.2 * b.t);
    }
    expect(banded).toBeGreaterThanOrEqual(1);
  });

  it('a spot of a page is found again where it was before the paper was drawn along to the crease', () => {
    for (const fold of ['side', 'top'] as const) {
      const b = torn(fold), steps = { first: 1, round: 0, grow: 0.2, most: 4 };
      for (const page of PAGE_IDS) {
        const flat = leafPanel({ ...b, crease: { off: 0, skew: 0 } }, page, steps)!, drawn = leafPanel(b, page, steps)!;
        let far = 0, moved = 0;
        for (let i = 0; i < flat.xy.length; i += 2) {
          const [x, y] = asDrawn(b, page, drawn.xy[i], drawn.xy[i + 1]);
          far = Math.max(far, Math.hypot(x - flat.xy[i], y - flat.xy[i + 1]));
          moved = Math.max(moved, Math.hypot(drawn.xy[i] - flat.xy[i], drawn.xy[i + 1] - flat.xy[i + 1]));
        }
        expect(moved).toBeGreaterThan(0.5);
        expect(far).toBeLessThan(0.02);
      }
    }
  });
});
