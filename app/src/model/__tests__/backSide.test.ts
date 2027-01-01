/** A gold card is one sheet: gold on its outside, the plain back of that sheet inside. Its other pages used to be silver (Project.backedAs). */
import { beforeAll, describe, expect, it } from 'vitest';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { normalizeProject } from '../../project/zip';
import { SceneBuilder } from '../../three/scene3d';
import { createProject, createShapeLayer } from '../factory';
import { asBackSide, foldCard, pageProject, PAGE_IDS, switchPage, type PageId } from '../pages';
import { getPaperType } from '../papers';
import type { PaperTypeId, Project } from '../types';

let E: typeof import('../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../engine/Engine');
}, 90000);

function card(type: PaperTypeId, color: string, old = false): Project {
  const p = createProject({ dpi: 60 });
  if (old) delete p.backedAs;
  return foldCard({ ...p, background: { ...p.background, color, paper: { ...p.background.paper, type } } }, 'side');
}
/** What is drawn of a page: its paper and colour, on its own (3D, photo, files) and as the page being worked on. */
const seen = (p: Project, page: PageId) => [pageProject(p, page), switchPage(p, page)].map((q) => { const { background: b } = E.engine.renderInput(q).project; return `${b.paper.type} ${b.color}`; });
const all = (p: Project) => PAGE_IDS.map((page) => { const [a, b] = seen(p, page); expect(a).toBe(b); return a; });

describe('the pages of a card folded out of a sheet with a skin', () => {
  it.each([['foil', '#d9b45a'], ['glitter', '#2050a0'], ['wrapping', '#2050a0']] as const)('%s: front and back alike, the plain back of it inside', (type, color) => {
    const back = `cardstock ${getPaperType(type).backColor}`;
    expect(all(card(type, color))).toEqual([`${type} ${color}`, back, back, `${type} ${color}`]);
  });

  it('is no mirror there, as thick as before, and pale at its cut edge; the paper of the card stays what it is', () => {
    const p = card('foil', '#d9b45a'), inside = pageProject(p, 'inside-right');
    const m = (q: Project) => new SceneBuilder().build(E.engine.renderInput(q)).sheets[0].material;
    expect([m(pageProject(p, 'front')).metallic, m(inside).metallic, m(pageProject(p, 'back')).metallic]).toEqual([1, 0, 1]);
    expect(m(inside).thicknessMm).toBe(m(pageProject(p, 'front')).thicknessMm);
    expect(switchPage(p, 'inside-right').background.paper.type).toBe('foil');
    expect(asBackSide(inside)).toBe(asBackSide(inside));
    // (nothing of it is saved)
    expect(JSON.stringify(switchPage(switchPage(p, 'inside-right'), 'front'))).not.toContain('behind');
  });

  it('a sheet dyed all through has one colour everywhere, as before', () => {
    for (const type of ['construction', 'cardstock'] as const) expect(all(card(type, '#2050a0'))).toEqual(Array(4).fill(`${type} #2050a0`));
  });

  it('an older card keeps its silver pages until it is updated, also through a file; then what lies on them stays', () => {
    const old = card('foil', '#d9b45a', true), was = all(old);
    expect(was.slice(1)).toEqual(Array(3).fill(was[1]));
    expect(was[1]).toMatch(/^foil /);
    let used = switchPage(old, 'back');
    used = switchPage({ ...used, layers: [createShapeLayer(used, 'heart', '#c33')] }, 'inside-left');
    used = switchPage({ ...used, background: { ...used.background, color: '#123456' } }, 'front');
    const again = normalizeProject(JSON.parse(JSON.stringify(used)));
    expect(all(again)).toEqual([was[0], 'foil #123456', was[2], was[3]]);
    expect(olderLook(again).items.map((i) => i.id)).toContain('backs');
    const now = toNewestLook(again);
    expect(all(now)).toEqual(['foil #d9b45a', 'cardstock #123456', `cardstock ${getPaperType('foil').backColor}`, 'foil #d9b45a']);
    expect(switchPage(now, 'back').layers).toHaveLength(1);
    expect(olderLook(now).items.map((i) => i.id)).not.toContain('backs');
    expect(olderLook(card('construction', '#2050a0', true)).items.map((i) => i.id)).not.toContain('backs');
  });
});
