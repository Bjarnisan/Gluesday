/**
 * A burn is worked out beside the page. Whatever is done meanwhile must come out as if the page had waited: a second burn, undo and redo, another edit,
 * another card, another piece picked. Each case is run at once after the burn, a little later and while the worker is at it, and compared with
 * the same done after the burn was through.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InProcessWorker } from '../../build/__tests__/fakeWorker';
import { PieceWorkerPool } from '../../build/worker/pool';
import { decodeBurn } from '../../model/burn';
import type { Layer, Project } from '../../model/types';
import { markHistory, rewindTo, useStore } from '../../state/store';
import { anyUnfinished, finishNow, whenFinished } from '../../state/unfinished';
import { burnTheEdges, cardGrid, commit } from '../actions';
import { burntOver, underChar } from '../layered';
import { layerMatrix } from '../../engine/Engine';
import { cardToBurn } from './sameWays';

const m = vi.hoisted(() => ({ pool: null as unknown }));
vi.mock('../../build/worker/pool', async (orig) => ({ ...(await orig<object>()), getPiecePool: () => m.pool }));

// (nothing is drawn here)
vi.stubGlobal('requestAnimationFrame', () => 1);

const st = () => useStore.getState();
let card: Project;
beforeEach(async () => {
  m.pool = new PieceWorkerPool(2, () => new InProcessWorker() as unknown as Worker);
  card ??= { ...(await cardToBurn({ seed: 5, skill: 0.5, as: 3, sizeMm: { w: 74, h: 105 } })).project, createdAt: 1234 };
  finishNow();
  st().setProject(structuredClone(card));
});

/** The card, the steps before and after it and what is picked, without what is new every time (times, step ids). */
const now = () => {
  const plain = (p: Project) => ({ ...p, updatedAt: 0 }), step = (e: { project: Project; label: string; selection?: string[] }) => [plain(e.project), e.label, e.selection];
  return JSON.stringify([plain(st().project), st().past.map(step), st().future.map(step), st().selection, st().dirty]);
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Until the burn is being worked out: as soon as the pieces are there. */
const underWay = async () => {
  for (let i = 0; i < 2000 && !anyUnfinished(); i++) await wait(1);
  expect(anyUnfinished()).toBe(true);
};
const burnt = () => st().past.filter((e) => e.label.startsWith('Burn')).length;

/** A match held to the card for a moment, as BurnLayer does it. */
function press(g: Awaited<ReturnType<typeof cardGrid>>, x: number, y: number): void {
  g.sim.cool();
  for (let t = 0; t < 2.4; t += 1 / 60) {
    if (t < 1.4) g.sim.permit(x, y, 9);
    g.sim.stepHeld(1 / 60, t < 1.4 ? [{ x, y, power: 4, radius: 3.6 }] : [], t < 1.4 ? 0 : 3.2);
  }
}

/** `act` right after the edges were asked to burn, at several moments, against `act` after they had burnt. */
async function sameAsWaiting(act: () => unknown, how: { first?: () => void } = {}): Promise<string> {
  let want = '', meanwhile = 0;
  for (const after of [-1, 0, 5, 30, 80, 200]) {
    st().setProject(structuredClone(card));
    how.first?.();
    const burn = burnTheEdges();
    if (after < 0) await burn;
    else await underWay();
    if (after > 0) await wait(after);
    if (anyUnfinished()) meanwhile++;
    await act();
    await burn;
    await whenFinished();
    const is = now();
    if (after < 0) want = is;
    else expect(is === want, `after ${after} ms`).toBe(true);
  }
  expect(meanwhile).toBeGreaterThan(1);
  return want;
}

describe('while a burn is worked out', () => {
  it('an undo takes it back, and a redo brings it again', async () => {
    await sameAsWaiting(() => st().undo());
    expect([burnt(), st().future.length, !!st().project.burn]).toEqual([0, 1, false]);
    await sameAsWaiting(() => (st().undo(), st().redo()));
    expect([burnt(), st().future.length, !!st().project.burn]).toEqual([1, 0, true]);
  }, 120_000);

  it('another edit comes after it, as a step of its own', async () => {
    await sameAsWaiting(() => st().updateLayer('l1', (l) => void (l.transform.x += 7), { label: 'Move' }));
    expect(st().past.map((e) => e.label)).toEqual(['Burn the edges', 'Move']);
    expect(st().past[1].project.burn).toBeTruthy();
  }, 120_000);

  it('another piece can be picked: the burn does not hold it up, and its step remembers what was picked before', async () => {
    await sameAsWaiting(() => st().select(['l1']), { first: () => st().select(['l0']) });
    expect([st().selection, st().past[0].selection]).toEqual([['l1'], ['l0']]);
    const burn = burnTheEdges();
    await underWay();
    st().select(['l2']);
    expect(anyUnfinished()).toBe(true);
    await burn;
    expect(st().selection).toEqual(['l2']);
  }, 120_000);

  it('a drag that began meanwhile can be taken back', async () => {
    const burn = burnTheEdges();
    await underWay();
    const mark = markHistory(), x = st().project.layers.find((l) => l.id === 'l1')!.transform.x;
    await burn;
    st().updateLayer('l1', (l) => void (l.transform.x += 7), { label: 'Move', coalesce: 'drag' });
    expect(rewindTo(mark)).toBe(true);
    expect(st().project.layers.find((l) => l.id === 'l1')!.transform.x).toBe(x);
    expect([burnt(), !!st().project.burn]).toEqual([1, true]);
  }, 60_000);

  it('another card can be opened, which stays unburnt; the one before was burnt when it was left', async () => {
    const other = { ...structuredClone(card), id: 'another', name: 'Another' };
    let left: Project | null = null;
    const off = useStore.subscribe((s, was) => { if (s.project.id === 'another' && was.project.id !== 'another') left = was.project; });
    await sameAsWaiting(() => ((left = null), st().setProject(structuredClone(other)), expect(left!.burn).toBeTruthy()));
    off();
    expect([st().project.id, st().project.burn, st().past.length]).toEqual(['another', undefined, 0]);
  }, 120_000);

  it('the edges can be burnt again: two steps, the second on what the first left', async () => {
    await sameAsWaiting(() => burnTheEdges());
    expect(burnt()).toBe(2);
  }, 120_000);

  it('the match can burn on: every press is a step, in the order they were made, the same as one after another', async () => {
    const run = async (waits: boolean) => {
      st().setProject(structuredClone(card));
      const g = await cardGrid(), written: number[] = [];
      for (const [n, x, y] of [[0, 25, 30], [1, 50, 70], [2, 27, 36]]) {
        press(g, x, y);
        commit(g, `Burn ${n}`, () => written.push(n));
        if (waits) await whenFinished();
      }
      expect(anyUnfinished()).toBe(!waits);
      await whenFinished();
      expect(written).toEqual([0, 1, 2]);
      return now();
    };
    const want = await run(true);
    expect((await run(false)) === want).toBe(true);
    expect(burnt()).toBe(3);
    st().undo();
    st().undo();
    expect(st().past.map((e) => e.label)).toEqual(['Burn 0']);
  }, 120_000);

  it('it comes out the same without workers, and when all of them break', async () => {
    await burnTheEdges();
    const want = now();
    m.pool = null;
    st().setProject(structuredClone(card));
    await burnTheEdges();
    expect(now() === want).toBe(true);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {}), made: InProcessWorker[] = [];
    m.pool = new PieceWorkerPool(2, () => (made.push(new InProcessWorker()), made.at(-1) as unknown as Worker));
    st().setProject(structuredClone(card));
    const burn = burnTheEdges();
    await underWay();
    await wait(20);
    made.forEach((w) => w.fail('it broke'));
    await burn;
    expect(now() === want).toBe(true);
    warn.mockRestore();
  }, 120_000);

  it('the marks under burnt pieces that came along are those the next picture would work out', async () => {
    await burnTheEdges();
    const p = st().project, over = burntOver(p).map((l: Layer) => ({ map: l.burn!, matrix: layerMatrix(l, null) })), mm = p.canvas.dpi / 25.4;
    expect(over.length).toBeGreaterThan(1);
    const came = underChar(p.burn!, over, mm), fresh = underChar({ ...p.burn! }, over, mm);
    expect(came).not.toBe(fresh);
    expect(came).toEqual(fresh);
    expect(decodeBurn(came)).toEqual(decodeBurn({ ...fresh }));
  }, 60_000);
});
