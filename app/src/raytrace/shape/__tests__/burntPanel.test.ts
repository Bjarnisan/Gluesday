/** A folded card that fire burnt through, in a photo: one looks through the hole, whatever outline the card has. */
import { describe, expect, it } from 'vitest';
import { emptyGrid, encodeBurn, mirrorBurn } from '../../../model/burn';
import { createProject } from '../../../model/factory';
import { OPENING_VERSION, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../model/pages';
import type { Project } from '../../../model/types';
import type { Scene3D } from '../../../three/scene3d';
import type { Book } from '../../../ui/pages/card3d/book';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { panel, type Pages } from '../standing';

/** 30 x 36 mm, a hole of 4 mm radius at (12, 14) mm of the front, which goes through to the page behind it. */
const W = 30, H = 36, AT = [12, 14] as const, R = 4;
function burnt(fold: FoldKind, look: Partial<Project['background']>): Book {
  const made = createProject({ styleId: 'cutglue' }), k = made.canvas.dpi / 25.4, w = Math.round(W * k), h = Math.round(H * k), cell = Math.max(1, Math.round(0.4 * k));
  made.id = 'burnt-and-folded';
  made.canvas = { ...made.canvas, widthPx: w, heightPx: h };
  made.background = { ...made.background, ...look };
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), g = emptyGrid(0, 0, cell, gw, gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) g.gone[j * gw + i] = Math.hypot(((i + 0.5) * cell) / k - AT[0], ((j + 0.5) * cell) / k - AT[1]) < R ? 255 : 0;
  const burn = encodeBurn(g), face = { color: made.background.color, imageAssetId: null };
  const project: Project = { ...made, burn, opening: { v: OPENING_VERSION, fold, open: 'front', parked: { 'inside-left': { face, layers: [], burn: mirrorBurn(burn, fold === 'side' ? w : h, fold === 'side' ? 'x' : 'y') } } } };
  const of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, Project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
  return { ...bookFrom(of, fold, scenes, null), fine: true };
}
/** Is there paper at a spot of the page's face? */
function paperOn(b: Book, page: PageId): (x: number, y: number) => boolean {
  const m = panel(b, page, 7), P = m.position;
  return (x, y) => {
    const side = (a: number, c: number): number => (P[3 * c] - P[3 * a]) * (y - P[3 * a + 1]) - (P[3 * c + 1] - P[3 * a + 1]) * (x - P[3 * a]);
    for (let i = 0; i < m.groups[0].count; i += 3) {
      const p = m.index[i], q = m.index[i + 1], r = m.index[i + 2], s = [side(p, q), side(q, r), side(r, p)];
      if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return true;
    }
    return false;
  };
}

describe('a folded card with a burnt hole, in a photo', () => {
  const looks: [string, Partial<Project['background']>][] = [['a plain card', { edge: 'clean' }], ['a torn card', { edge: 'torn' }]];
  const round = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const fold of ['side', 'top'] as const) for (const [name, look] of looks) it(`${fold} fold, ${name}: the hole goes through both pages of the leaf, the paper round it and the other leaf are whole`, () => {
    const b = burnt(fold, look), behind = fold === 'side' ? [W - AT[0], AT[1]] : [AT[0], H - AT[1]];
    for (const [page, spot] of [['front', AT], ['inside-left', behind]] as [PageId, readonly number[]][]) {
      const paper = paperOn(b, page), [x, y] = [spot[0], -spot[1]];
      expect(paper(x, y), `${page}: in the hole`).toBe(false);
      for (const [dx, dy] of round) {
        expect(paper(x + 0.7 * R * dx, y + 0.7 * R * dy), `${page}: in the hole, off its middle`).toBe(false);
        expect(paper(x + 1.4 * R * dx, y + 1.4 * R * dy), `${page}: beside the hole`).toBe(true);
      }
    }
    for (const page of ['inside-right', 'back'] as const) expect(paperOn(b, page)(AT[0], -AT[1]), page).toBe(true);
    // the front carries the cut side down to the other page: round the hole too
    const m = panel(b, 'front', 7), P = m.position;
    let atHole = 0;
    for (let i = m.groups[2].start; i < m.groups[2].start + m.groups[2].count; i++) if (Math.abs(Math.hypot(P[3 * m.index[i]] - AT[0], P[3 * m.index[i] + 1] + AT[1]) - R) < 0.8) atHole++;
    expect(atHole).toBeGreaterThan(30);
  }, 60_000);
});
