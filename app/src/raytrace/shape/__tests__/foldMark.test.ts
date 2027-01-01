/** What a fold leaves for good: uneven along its length, never a hole, both panels still meet in it, and the opened card does not lie flat again. */
import { describe, expect, it, vi } from 'vitest';
import { PAGE_IDS, foldCard, pageProject, type FoldKind, type PageId } from '../../../model/pages';
import { createProject } from '../../../model/factory';
import type { Scene3D } from '../../../three/scene3d';
import { bookSize, onPage, panelSpan } from '../../../ui/pages/card3d/book';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { foldShape } from '../../../ui/pages/foldLine';
import type { V3 } from '../../scene';
import { moreOpened, openedFibres } from '../creases';
import { foldCreases, foldMark, onPaper, onPicture, staysOpen, wornAt } from '../foldMark';
import { panel, stand, type FoldedCard, type Pages } from '../standing';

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

const LAMP = Math.atan2(-0.4, -0.6), HC = 148, T = 0.3;
function folded(fold: FoldKind, skill?: number, old = false) {
  const made = createProject({ styleId: 'cutglue' });
  made.id = 'keeps';
  if (skill !== undefined) made.pieceDefaults = { ...made.pieceDefaults, skill } as typeof made.pieceDefaults;
  if (old) delete made.softFold;
  const project = foldCard(made, fold), shape = foldShape(project);
  const of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, typeof project>;
  const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
  const book: FoldedCard['book'] = { ...bookFrom(of, fold, scenes, null), fine: true };
  book.mark = foldMark(shape, fold, bookSize(book).Hc, book.t, !!project.softFold);
  return { project, shape, card: { book, scenes, inputs: {} as FoldedCard['inputs'] } };
}
const spread = (v: number[]): number => { const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
const along = Array.from({ length: 2 * HC }, (_, i) => -i / 2);

describe('the mark of a fold', () => {
  it('is a shallow groove with swellings that come and go, never deeper than a third of the board', () => {
    const m = foldMark(folded('side', 0.5).shape, 'side', HC, T);
    for (const y of along) for (const s of [0, 0.1, 0.3, 0.5, 0.8, 1.5]) for (const side of [0, 1] as const) {
      const z = m.inside(side, y, s);
      expect(z).toBeGreaterThan(-0.34 * T);
      expect(z).toBeLessThan(0.6 * T);
    }
    const swell = along.map((y) => m.inside(0, y, 0.5));
    expect(swell.filter((z) => z > 0.01).length / swell.length).toBeGreaterThan(0.15);
    expect(swell.filter((z) => z < 0.003).length / swell.length).toBeGreaterThan(0.25);
    expect(spread(swell)).toBeGreaterThan(0.004);
    // (the two sides are not each other's mirror image)
    expect(spread(along.map((y) => m.inside(0, y, 0.5) - m.inside(1, y, 0.5)))).toBeGreaterThan(0.004);
    for (const y of along) { expect(m.valley(0, y, 0)).toBeCloseTo(0, 9); expect(m.inside(0, y, 0)).toBeCloseTo(m.inside(1, y, 0), 9); }
    expect(m.inside(0, -40, 5)).toBe(0);
  });

  it('the swellings beside it come up and go down softly: none begins with a step, which looked like small square blocks along the fold', () => {
    for (const fold of ['side', 'top'] as const) for (const seed of [3, 1009, 77777]) {
      const m = foldMark({ ...folded(fold, 0.5).shape, seed }, fold, HC, T);
      let steep = 0, high = 0;
      // (further out than any tuft or crack)
      for (const side of [0, 1] as const) for (let y = 0; y > -HC; y -= 0.05) {
        const z = m.inside(side, y, 0.95);
        high = Math.max(high, z);
        steep = Math.max(steep, Math.abs(m.inside(side, y - 0.05, 0.95) - z) / 0.05);
      }
      expect(high, `${fold} ${seed}`).toBeGreaterThan(0.02);
      expect(steep, `${fold} ${seed}`).toBeLessThan(0.08);
    }
  });

  it('cracks are short and never one width: torn fibres, no cut of a knife', () => {
    for (const seed of [3, 1009, 77777]) {
      const m = foldMark({ ...folded('side', 0.5).shape, seed, soft: () => 1 }, 'side', HC, T), wide: number[] = [];
      let run = 0, longest = 0, runs = 0;
      for (let y = 0; y > -HC; y -= 0.05) {
        let n = 0;
        // (deeper than the groove ever is)
        for (let x = -0.9; x <= 0.9; x += 0.03) if (m.inside(x < 0 ? 0 : 1, y, Math.abs(x)) < -0.055) n++;
        if (n) { wide.push(n); run += 0.05; if (run < 0.06) runs++; } else run = 0;
        longest = Math.max(longest, run);
      }
      expect(runs).toBeGreaterThan(3);
      expect(longest).toBeLessThan(1.5);
      expect(spread(wide)).toBeGreaterThan(0.8);
    }
  });

  it('the line is paler by as much dye as the sheet has to lose: much on dark green and red, next to nothing on white', () => {
    const light = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], gain = (c: number[]): number => light(openedFibres(c)) / light(c);
    expect(gain([0.014, 0.1, 0.045])).toBeGreaterThan(2);
    expect(gain([0.17, 0.008, 0.012])).toBeGreaterThan(1.8);
    expect(gain([0.76, 0.21, 0.33])).toBeLessThan(1.9);
    expect(gain([0.9, 0.89, 0.87])).toBeLessThan(1.08);
    const { card, shape } = folded('side');
    expect(foldCreases(card.book, 'inside-left', shape).opened).toBe(true);
    // (paler and duller together: less full a colour for the light it throws back, and still its own colour)
    const full = (c: readonly number[]): number => (Math.max(...c) - Math.min(...c)) / Math.max(...c);
    for (const c of [[0.014, 0.1, 0.045], [0.27, 0.012, 0.016]]) { const o = openedFibres(c); expect(full(o)).toBeLessThan(0.93 * full(c)); expect(full(o)).toBeGreaterThan(0.4); }
    const torn = (c: number[]): number => { const { data } = foldCreases(card.book, 'inside-left', shape, moreOpened(c)); let s = 0, n = 0; for (let i = 0; i < data.length; i += 4) if (data[i]) { s += data[i]; n++; } return s / n / 255; };
    const white = torn([0.9, 0.89, 0.87]);
    expect(Math.abs(torn([0.014, 0.1, 0.045]) / white - 1)).toBeLessThan(0.06);
    expect(torn([0.27, 0.012, 0.016])).toBeGreaterThan(1.2 * white);
    expect(torn([0.76, 0.21, 0.33])).toBeCloseTo(white, 9);
  });

  it('a new card shows fainter wear and fewer tufts than one saved before, which keeps its fold as it was', () => {
    const [now, was] = [false, true].map((old) => {
      const { card, shape, project } = folded('side', 0.5, old), m = card.book.mark!, { data } = foldCreases(card.book, 'inside-left', shape);
      let red = 0;
      for (let i = 0; i < data.length; i += 4) red += data[i];
      return { soft: m.soft, red, tufts: along.filter((y) => [0, 0.2, 0.4].some((s) => m.inside(0, y, s) > 0.03)).length, mark: project.softFold };
    });
    expect([now.mark, now.soft, was.mark, was.soft]).toEqual([1, true, undefined, false]);
    expect(now.red).toBeLessThan(0.85 * was.red);
    expect(now.tufts).toBeLessThan(was.tufts);
  });

  it('is worn most at its ends, and less where a clumsy hand did not press', () => {
    for (const fold of ['side', 'top'] as const) {
      const { shape } = folded(fold, 0), w = wornAt(shape, fold, HC), mean = (from: number, to: number): number => { let s = 0; for (let i = 0; i < 40; i++) s += w(-(from + ((to - from) * i) / 40)); return s / 40; };
      for (const y of along) { expect(w(y)).toBeGreaterThanOrEqual(0); expect(w(y)).toBeLessThanOrEqual(1); }
      const even = wornAt({ ...shape, soft: () => 1 }, fold, HC), end = (even(-0.5) + even(-HC + 0.5)) / 2;
      expect(end).toBeGreaterThan(along.reduce((s, y) => s + even(y), 0) / along.length);
      expect(mean(0, HC)).toBeLessThan(along.reduce((s, y) => s + even(y), 0) / along.length);
    }
  });

  it('shows less on a card made by the best hands', () => {
    const [clumsy, best] = [0, 1].map((skill) => foldMark({ ...folded('side', skill).shape, seed: 5, soft: () => 1 }, 'side', HC, T));
    expect(spread(along.map((y) => best.valley(0, y, 7)))).toBeLessThan(0.75 * spread(along.map((y) => clumsy.valley(0, y, 7))));
  });

  it('turns over more than the thickness of the board, and both halves stay bent beside it, each in its own way', () => {
    for (const t of [0.1, 0.3, 0.4]) {
      const m = foldMark(folded('side', 0.5).shape, 'side', HC, t), slope = (half: 0 | 1, y: number, s: number): number => (m.valley(half, y, s + 0.01) - m.valley(half, y, s)) / 0.01;
      const mean = (s: number): number => along.reduce((sum, y) => sum + slope(1, y, s), 0) / along.length, most = Math.max(...[0.5, 1, 1.5, 2, 3].map(mean));
      // from the crease to half of its slope: with both halves the turn is wider than the board is thick
      let half = 0;
      while (mean(half) < 0.5 * most) half += 0.02;
      expect(2 * half).toBeGreaterThan(t);
      expect(2 * half).toBeLessThan(4 * t + 0.4);
      // the bend: still there 5 mm out, gone at 60
      expect(mean(5)).toBeGreaterThan(0.25 * most);
      expect(Math.abs(mean(60))).toBeLessThan(0.02 * most);
      expect(spread(along.map((y) => slope(0, y, 3) - slope(1, y, 3)))).toBeGreaterThan(0.01);
    }
  });

  it('stays open by 1.3 to 4.3 degrees, more in thick board, and not the same on every card', () => {
    const of = (seed: number, t: number): number => (staysOpen({ ...folded('side').shape, seed }, t) * 180) / Math.PI, many = Array.from({ length: 60 }, (_, i) => of(7919 * i + 3, 0.3));
    for (const v of many) { expect(v).toBeGreaterThan(1.2); expect(v).toBeLessThan(4.4); }
    expect(spread(many)).toBeGreaterThan(0.35);
    expect(of(11, 0.4)).toBeGreaterThan(of(11, 0.1) + 0.35);
  });

  it('is on the map of broken fibres along the crease only, and as an inside that was pulled open again: torn, but less than an outside', () => {
    const { card, shape } = folded('side'), b = card.book, m = foldCreases(b, 'inside-right', shape), { edgeX } = panelSpan(b, 'inside-right');
    let on = 0, off = 0;
    for (let j = 0; j < m.height; j++) for (let i = 0; i < m.width; i++) {
      const o = 4 * (j * m.width + i), [x, y] = onPaper(b, 'inside-right', ((i + 0.5) * b.W) / m.width, (-(j + 0.5) * b.H) / m.height), d = Math.abs(x - edgeX(y));
      if (d < 0.6) on = Math.max(on, m.data[o]);
      if (d > 1.3) off = Math.max(off, m.data[o]);
      if (!(m.data[o + 1] > 100 && m.data[o + 1] < 230)) expect.fail(`${m.data[o + 1]} at ${i}, ${j}`);
    }
    expect(on).toBeGreaterThan(120);
    expect(off).toBe(0);
  });

  for (const fold of ['side', 'top'] as const) it(`${fold} fold: the picture of every page and its broken line reach the crease, also where that lies beside the middle`, () => {
    const { card, shape } = folded(fold, 0.5), b: FoldedCard['book'] = { ...card.book, crease: { off: -1.5, skew: -0.017 } }, { Hc } = bookSize(b);
    for (const page of PAGE_IDS) {
      const { edgeX, outerX } = panelSpan(b, page), m = page.startsWith('inside') ? foldCreases(b, page, shape) : null;
      for (let y = -5; y > -Hc; y -= 9) {
        const e = edgeX(y), on = (d: number): [number, number] => onPage(b, page)(e + Math.sign(outerX - e) * d, y);
        // (never the same spot of the picture for two spots of the paper, and none of it lost)
        const a = onPicture(b, page, ...on(0.1)), c = onPicture(b, page, ...on(1.1));
        expect(Math.hypot(a[0] - c[0], a[1] - c[1]), `${page} ${y}`).toBeGreaterThan(0.75);
        const there = on(2.3), back = onPaper(b, page, ...onPicture(b, page, ...there));
        expect(Math.hypot(back[0] - there[0], back[1] - there[1])).toBeLessThan(0.05);
        if (!m) continue;
        const [px, py] = onPicture(b, page, ...on(0.25)), o = 4 * (Math.min(m.height - 1, Math.floor((-py / b.H) * m.height)) * m.width + Math.min(m.width - 1, Math.floor((px / b.W) * m.width)));
        expect(m.data[o], `${page} ${y}`).toBeGreaterThan(120);
        expect(Math.abs(m.data[o + 3] - 128)).toBeLessThan(40);
      }
      for (const v of panel(b, page).uv) if (!(v >= 0 && v <= 1)) throw new Error(`${page}: ${v} is outside its picture`);
    }
  });

  for (const fold of ['side', 'top'] as const) it(`${fold} fold: opened, the card keeps an angle, rests on the table, and its two insides meet all along the crease`, () => {
    const { card, project } = folded(fold), b = card.book, at = stand(project, card, { pose: 'open' }, LAMP), { Hc } = bookSize(b), n: V3 = [0, 0, 0], p: V3 = [0, 0, 0], up: V3[] = [];
    for (const page of ['inside-left', 'inside-right'] as const) { at.place[page](b.W / 2, b.H / 2, b.t, 0, 0, 1, p, n); up.push([...n] as V3); }
    const angle = (Math.acos(Math.min(1, up[0][0] * up[1][0] + up[0][1] * up[1][1] + up[0][2] * up[1][2])) * 180) / Math.PI;
    expect(angle).toBeGreaterThan(1.2);
    expect(angle).toBeLessThan(12);
    // (a stiff V does not balance on its fold: it lies on one of its halves)
    const lean = up.map((v) => (Math.acos(Math.min(1, v[2])) * 180) / Math.PI);
    expect(Math.min(...lean)).toBeLessThan(3);
    for (let y = -1; y > -Hc; y -= 2.7) {
      const [q, r] = (['inside-left', 'inside-right'] as const).map((page) => { const [x, py] = onPage(b, page)(panelSpan(b, page).edgeX(y), y), v: V3 = [0, 0, 0]; at.place[page](x, -py, b.t, 0, 0, 1, v, [0, 0, 0]); return v; });
      expect(Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]), `${y}`).toBeLessThan(0.05);
    }
    let low = Infinity;
    for (const page of PAGE_IDS) { const P = panel(b, page).position; for (let i = 0; i < P.length; i += 3) { at.place[page](P[i], -P[i + 1], P[i + 2], 0, 0, 1, p, n); low = Math.min(low, p[2]); } }
    expect(low).toBeGreaterThan(-0.049 - 0.03);
    expect(low).toBeLessThan(-0.049 + 0.03);
  });
});
