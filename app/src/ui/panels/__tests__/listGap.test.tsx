/** A row of the Layers list let go in the 3 px between two rows, which are no row: it goes where the line shows it, as on a row. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../ai/sources', () => ({ useThumb: () => null })); // (thumbnails come from IndexedDB)

import { useStore } from '../../../state/store';
import { mountCounted, type CountedPage } from './standInPage';
import { crowdedCard } from './crowdedCard';

const st = () => useStore.getState();
let page: CountedPage;
type Props = Record<string, (e: unknown) => void>;
const row = (id: string): Props => page.propsOf(page.find((p) => p['data-node-id'] === id && typeof p.onDragOver === 'function')[0]) as unknown as Props;
const list = (): Props => page.propsOf(page.find((p) => typeof p.className === 'string' && p.className.startsWith('lp-list'))[0]) as unknown as Props;
/** An event of a drag, near the lower edge of the row it is on. */
const drag = () => {
  const e = {
    defaultPrevented: false,
    clientX: 5,
    clientY: 46,
    relatedTarget: null,
    currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, right: 200, bottom: 50, width: 200, height: 50 }), contains: () => false, closest: () => null },
    target: { closest: () => null },
    dataTransfer: { effectAllowed: '', dropEffect: '', setData: () => undefined },
    preventDefault: () => void (e.defaultPrevented = true),
    stopPropagation: () => undefined,
  };
  return e;
};
const order = (): string => st().project.layers.map((l) => l.id).join(' ');
/** Two pieces near the top of the list that are in no group, the upper one first. */
const two = (): [string, string] => {
  const free = st().project.layers.map((l) => l.id).filter((id) => !st().project.groups?.parent[id]).reverse();
  return [free[0], free[2]];
};
const anew = (): Promise<void> =>
  page.act(() => {
    st().setProject(crowdedCard(), { savedName: 'Crowded' });
    st().select([two()[0]]);
    return vi.advanceTimersByTimeAsync(40);
  });

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  st().setProject(crowdedCard(), { savedName: 'Crowded' });
  page = await mountCounted(async () => {
    const { LayersPanel } = await import('../LayersPanel');
    return <LayersPanel />;
  });
}, 30_000);
afterAll(() => (vi.useRealTimers(), page.unmount()));
beforeEach(anew);

const overRow = async (held: string, on: string): Promise<void> => {
  const start = page.find((p) => typeof p.onDragStart === 'function' && p['data-node-id'] === held)[0];
  await page.act(() => (page.propsOf(start) as unknown as Props).onDragStart(drag()));
  await page.act(() => row(on).onDragOver(drag()));
};

it('let go between two rows it lands as it does on the row above the gap', async () => {
  const [held, on] = two(), before = order();
  await overRow(held, on);
  await page.act(() => row(on).onDrop(drag()));
  const onRow = order();
  expect(onRow).not.toBe(before);

  await anew();
  expect(order()).toBe(before);
  await overRow(held, on);
  const over = drag();
  await page.act(() => list().onDragOver(over));
  expect(over.defaultPrevented, 'the browser may drop here').toBe(true);
  await page.act(() => list().onDrop(drag()));
  expect(order()).toBe(onRow);
});

it('a drop that a row has taken is not done twice, and with nothing held nothing is done', async () => {
  const [held, on] = two(), before = order();
  await page.act(() => list().onDrop(drag()));
  expect(order()).toBe(before);
  await overRow(held, on);
  await page.act(() => {
    const e = drag();
    row(on).onDrop(e);
    list().onDrop(e);
  });
  const once = st().project;
  await page.act(() => list().onDrop(drag()));
  expect(st().project).toBe(once);
});
