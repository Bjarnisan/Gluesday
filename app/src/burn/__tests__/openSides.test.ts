/**
 * "Burn the edges" of a card that folds: held shut to the flame its three open sides burn, both halves together, on all four pages; nothing
 * burns along the fold, and the fire goes out towards it. A flat card burns as it always did.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InProcessWorker } from '../../build/__tests__/fakeWorker';
import { PieceWorkerPool } from '../../build/worker/pool';
import { decodeBurn, mirrorBurn, sampleBurn, type BurnMap } from '../../model/burn';
import { createProject, createShapeLayer } from '../../model/factory';
import { foldCard, HINGE_EDGE, OTHER_FACE, otherFaceAxis, PAGE_IDS, pageContent, switchPage, type FoldKind, type PageId } from '../../model/pages';
import type { Layer, Project } from '../../model/types';
import { packProject, unpackProject } from '../../project/zip';
import { useStore } from '../../state/store';
import { finishNow } from '../../state/unfinished';
import { hashSeed } from '../../util/random';
import { burnTheEdges } from '../actions';
import { cardToBurn } from './sameWays';

const m = vi.hoisted(() => ({ pool: null as unknown }));
vi.mock('../../build/worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));
vi.stubGlobal('requestAnimationFrame', () => 1);
const st = () => useStore.getState();
beforeEach(() => void (m.pool = new PieceWorkerPool(2, () => new InProcessWorker() as unknown as Worker)));

const WMM = 90, HMM = 120, K = 90 / 25.4;
/** A folded card with two pieces a page: one that reaches the page's outer edge, one that lies at the fold. */
function folded(fold: FoldKind, skill = 0.5): Project {
  const made = { ...createProject({ dpi: 90, sizeMm: { w: WMM, h: HMM } }), id: 'open sides', createdAt: 1234 };
  made.pieceDefaults = { ...made.pieceDefaults, skill };
  const p = foldCard(made, fold);
  const on = (page: PageId): Layer[] => {
    const hinge = HINGE_EDGE[fold][page], across = hinge === 'left' ? [1, 0] : hinge === 'right' ? [-1, 0] : hinge === 'top' ? [0, 1] : [0, -1];
    return [['out', 1], ['in', -1]].map(([name, way]) => {
      const l = createShapeLayer(p, 'rect');
      l.id = `${page} ${name}`;
      l.seed = 7;
      l.width = l.height = 24 * K;
      const far = (fold === 'side' ? WMM : HMM) / 2 - 12;
      l.transform = { ...l.transform, x: (WMM / 2 + across[0] * (way as number) * far) * K, y: (HMM / 2 + across[1] * (way as number) * far) * K };
      return l;
    });
  };
  p.layers = on('front');
  p.opening!.parked = Object.fromEntries(PAGE_IDS.slice(1).map((page) => [page, { ...pageContent(p, page), layers: on(page) }]));
  return p;
}
const burnOf = (p: Project, page: PageId): BurnMap => pageContent(p, page).burn!;
/** A page's marks at a spot of the shut card: `f` mm from the fold, `a` mm along it. */
function shut(p: Project, fold: FoldKind, page: PageId): (f: number, a: number, what?: 'gone' | 'scorch') => number {
  const map = burnOf(p, page), g = decodeBurn(map), hinge = HINGE_EDGE[fold][page];
  return (f, a, what = 'gone') => {
    const along = fold === 'top' && page === 'back' ? WMM - a : a;
    const [x, y] = hinge === 'left' ? [f, along] : hinge === 'right' ? [WMM - f, along] : hinge === 'top' ? [along, f] : [along, HMM - f];
    return sampleBurn(g, g[what], x * K, y * K);
  };
}
/** How deep a side is burnt away, mm, looking in from it. */
const depth = (at: (d: number) => number, most = 30): number => { let d = 0.3; while (d < most && at(d) > 0.4) d += 0.25; return d - 0.3; };
const many = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe.each(['side', 'top'] as const)('a card with a %s fold', (fold) => {
  const F = fold === 'side' ? WMM : HMM, A = fold === 'side' ? HMM : WMM;
  /** The card as it was, and burnt once. */
  const once = async (skill = 0.5): Promise<[Project, Project]> => {
    finishNow();
    const was = folded(fold, skill);
    st().setProject(was);
    await burnTheEdges();
    return [was, st().project];
  };

  it('burns on its three open sides, on all four pages, and not along the fold: the fire goes out towards it', async () => {
    for (const skill of [0, 0.5, 1]) {
      const [, p] = await once(skill);
      for (const page of PAGE_IDS) {
        const at = shut(p, fold, page), name = `${page} ${skill}`;
        // the far side, and the two beside it
        expect(mean(many(20, (i) => depth((d) => at(F - d, 12 + (i / 19) * (A - 24))))), name).toBeGreaterThan(0.4);
        for (const end of [0, 1]) expect(mean(many(20, (i) => depth((d) => at(30 + (i / 19) * (F - 42), end ? A - d : d)))), name).toBeGreaterThan(0.4);
        // the fold is whole from end to end, and white
        for (let a = 0.3; a < A; a += 0.5) for (const f of [0.3, 1]) { expect(at(f, a), `${name} ${a}`).toBe(0); expect(at(f, a, 'scorch'), `${name} ${a}`).toBeLessThan(0.05); }
        // beside it less and less is gone: no step where the fire ends
        const along = many(60, (i) => Math.max(depth((d) => at(0.5 + i * 0.5, d)), depth((d) => at(0.5 + i * 0.5, A - d))));
        expect(Math.max(...along.slice(0, 5)), name).toBeLessThan(0.8);
        for (let i = 1; i < along.length; i++) expect(Math.abs(along[i] - along[i - 1]), `${name} ${i}`).toBeLessThan(skill ? 1.6 : 5);
      }
    }
  }, 240000);

  it('the two faces of a sheet are burnt away in the very same places, and the inner one is browned less far in', async () => {
    const [, p] = await once();
    for (const outer of ['front', 'back'] as const) {
      const inner = OTHER_FACE[outer], axis = otherFaceAxis(fold, outer), size = axis === 'x' ? p.canvas.widthPx : p.canvas.heightPx;
      const a = decodeBurn(mirrorBurn(burnOf(p, outer), size, axis)), b = decodeBurn(burnOf(p, inner));
      expect([b.x0, b.y0, b.w, b.h]).toEqual([a.x0, a.y0, a.w, a.h]);
      // (8 of 255 is nothing: a map keeps no fainter trace than that, and a hole begins at 96)
      expect(b.gone.every((v, i) => v === a.gone[i] || (!v && a.gone[i] === 8))).toBe(true);
      const brown = (g: typeof a): number => g.scorch.reduce((n, v, i) => n + (v > 40 && g.gone[i] < 96 ? 1 : 0), 0);
      expect(brown(b)).toBeLessThan(0.8 * brown(a));
      expect(brown(b)).toBeGreaterThan(0.2 * brown(a));
    }
  });

  it('the two halves are burnt alike, and the one nearer the flame loses a little more', async () => {
    const [, p] = await once(), near = shut(p, fold, 'front'), far = shut(p, fold, 'back');
    const both = many(60, (i) => [near, far].map((at) => depth((d) => at(F - d, 14 + (i / 59) * (A - 28))))).map(([n, f]) => n - f);
    expect(mean(both)).toBeGreaterThan(0.15);
    expect(mean(both)).toBeLessThan(1.2);
    expect(Math.max(...both.map(Math.abs))).toBeLessThan(2.6);
  });

  it('pieces burn with their page where they reach its edge, and those at the fold do not', async () => {
    const [was, p] = await once();
    for (const page of PAGE_IDS) {
      const [out, inside] = ['out', 'in'].map((n) => pageContent(p, page).layers.find((l) => l.id === `${page} ${n}`)!);
      const g = decodeBurn(out.burn!);
      expect(g.gone.some((v) => v > 200), page).toBe(true);
      // (it lies right on the fold: nothing of it is gone)
      expect(inside.burn ? decodeBurn(inside.burn).gone.every((v) => v === 0) : true, page).toBe(true);
      expect(pageContent(p, page).layers).toHaveLength(pageContent(was, page).layers.length);
    }
  });

  it('one undo takes all of it back, and a second fire goes on from the burnt edge, still not at the fold', async () => {
    const [was, p] = await once();
    expect(st().ui.status).toMatch(/three open sides/);
    const second = async () => { await burnTheEdges(); return st().project; }, more = await second();
    for (const page of PAGE_IDS) {
      const a = shut(p, fold, page), b = shut(more, fold, page), deep = (at: typeof a): number => mean(many(24, (i) => depth((d) => at(F - d, 14 + (i / 23) * (A - 28)))));
      expect(deep(b), page).toBeGreaterThan(deep(a) + 0.4);
      for (let y = 0.3; y < A; y += 1) expect(b(0.5, y)).toBe(0);
    }
    st().undo();
    expect(PAGE_IDS.map((page) => burnOf(st().project, page).data)).toEqual(PAGE_IDS.map((page) => burnOf(p, page).data));
    st().undo();
    for (const page of PAGE_IDS) {
      expect(pageContent(st().project, page).burn).toBeUndefined();
      expect(pageContent(st().project, page).layers).toEqual(pageContent(was, page).layers);
    }
  }, 60000);

  it('is the same from any page one is on, and the same when the page cannot wait; it is saved and opened', async () => {
    const all = (p: Project): string[] => PAGE_IDS.flatMap((page) => [burnOf(p, page).data, ...pageContent(p, page).layers.map((l) => l.burn?.data ?? '')]);
    const [was, p] = await once(), want = all(p);
    for (const page of ['inside-right', 'back'] as const) {
      st().setProject(switchPage(structuredClone(was), page));
      await burnTheEdges();
      expect(all(st().project)).toEqual(want);
      expect(st().project.opening!.open).toBe(page);
    }
    st().setProject(structuredClone(was));
    const burning = burnTheEdges();
    for (let i = 0; i < 400 && !st().past.length; i++) { await new Promise((r) => setTimeout(r, 2)); finishNow(); }
    await burning;
    expect(all(st().project)).toEqual(want);
    expect(all(unpackProject(packProject(st().project, [])).project)).toEqual(want);
  }, 60000);
});

it.each(['side', 'top'] as const)('a folded card with a shape of its own burns along its outline, not at the fold (%s)', async (fold) => {
  finishNow();
  const p = folded(fold);
  p.background = { ...p.background, shape: { v: 1, kind: 'stamp' } } as Project['background'];
  st().setProject(p);
  await burnTheEdges();
  const A = fold === 'side' ? HMM : WMM, F = fold === 'side' ? WMM : HMM;
  for (const page of PAGE_IDS) {
    const at = shut(st().project, fold, page);
    for (let a = 0.3; a < A; a += 0.5) expect(at(0.5, a), `${page} ${a}`).toBe(0);
    // (nowhere along the inside of the fold either)
    for (let a = 25; a < A - 25; a += 1) for (const f of [3, 6, 10]) expect(at(f, a), `${page} ${a} ${f}`).toBe(0);
    expect(mean(many(40, (i) => at(F - 2.2, 12 + (i / 39) * (A - 24), 'scorch'))), page).toBeGreaterThan(0.3);
  }
});

it('however often it is burnt something of the card is left, and then it says so', async () => {
  finishNow();
  st().setProject(folded('side', 0));
  for (let i = 0; i < 12; i++) await burnTheEdges();
  for (const page of PAGE_IDS) { const g = decodeBurn(burnOf(st().project, page)); expect(g.gone.filter((v) => v > 96).length / g.gone.length).toBeLessThan(0.75); }
  const before = st().past.length;
  await burnTheEdges();
  if (st().past.length === before) expect(st().ui.status).toMatch(/burnt already/);
}, 120000);

it('a flat card burns to the bit as it did before a folded one burnt another way', async () => {
  // (written down with the program as it was before. Never to be written anew to fit)
  const was: [boolean, number][] = [[false, 1010572630], [true, 9478411]];
  for (const [shape, hash] of was) {
    finishNow();
    st().setProject({ ...(await cardToBurn({ seed: 5, skill: 0.5, as: 3, sizeMm: { w: 74, h: 105 }, shape })).project, createdAt: 1234 });
    await burnTheEdges();
    const p = st().project;
    expect(hashSeed(JSON.stringify([p.burn, ...p.layers.map((l) => [l.id, l.burn])])), `${shape}`).toBe(hash);
  }
});
