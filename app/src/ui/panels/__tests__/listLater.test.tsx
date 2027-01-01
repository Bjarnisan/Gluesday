/** Many pieces that arrive at once come into the list one picture after they are on the card (ui/panels/listLater.ts). */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../../model/types';

vi.mock('../../ai/sources', () => ({ useThumb: () => null })); // (thumbnails come from IndexedDB)

import { useStore } from '../../../state/store';
import type { ListView } from '../listView';
import { MANY_ROWS, manyJoined } from '../listLater';
import { mountCounted, type CountedPage } from './standInPage';
import { crowdedCard, TOP } from './crowdedCard';

const st = () => useStore.getState();
let page: CountedPage;
/** What waits for the next picture. */
const due: (() => void)[] = [];
const picture = async (): Promise<void> => {
  await page.act(() => {
    due.splice(0).forEach((f) => f());
    return new Promise((ok) => setTimeout(ok, 20));
  });
};
const shown = (): string[] => page.find((p) => !!p['data-node-id'] && !!p.role).map((n) => page.propsOf(n)['data-node-id'] as string);
const marked = (): string[] => page.find((p) => !!p['data-node-id'] && p['aria-selected'] === true).map((n) => page.propsOf(n)['data-node-id'] as string);
const arrive = (n: number): string[] => {
  const top = st().project.layers.find((l) => l.id === TOP)!, more = Array.from({ length: n }, (_, i) => ({ ...structuredClone(top), id: `new${i}`, name: `New ${i}` }) as Layer);
  st().updateProject((d) => void d.layers.push(...more), { label: 'Paste' });
  st().select(more.map((l) => l.id));
  return more.map((l) => l.id);
};

beforeAll(async () => {
  st().setProject(crowdedCard(), { savedName: 'Crowded' });
  page = await mountCounted(async () => {
    const { LayersPanel } = await import('../LayersPanel');
    return <LayersPanel />;
  });
}, 30_000);
afterAll(() => page.unmount());

beforeEach(async () => {
  await page.act(() => {
    st().setProject(crowdedCard(), { savedName: 'Crowded' });
    st().select([TOP]);
    return new Promise((ok) => setTimeout(ok, 40));
  });
  due.length = 0;
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => due.push(f));
  vi.stubGlobal('cancelAnimationFrame', (n: number) => void (due[n - 1] = () => {}));
});
afterEach(() => vi.unstubAllGlobals());

describe('many pieces at once', () => {
  it('are in the list one picture later, and till then it is the old list with its old mark', async () => {
    const before = shown();
    let ids: string[] = [];
    await page.act(() => void (ids = arrive(20)));
    expect(st().project.layers).toHaveLength(170);
    expect(shown()).toEqual(before);
    expect(marked()).toEqual([TOP]);
    await picture();
    expect(shown()).toEqual([...[...ids].reverse(), ...before]);
    expect(new Set(marked())).toEqual(new Set(ids));
  });

  it('a few are there at once', async () => {
    await page.act(() => void arrive(MANY_ROWS - 1));
    expect(shown().filter((id) => id.startsWith('new'))).toHaveLength(MANY_ROWS - 1);
  });

  it('taken back before that picture: the list is the one of the card, and the next paste waits again', async () => {
    const before = shown();
    await page.act(() => void arrive(20));
    await page.act(() => st().undo());
    expect(shown()).toEqual(before);
    await picture();
    expect(shown()).toEqual(before);
    await page.act(() => void arrive(20));
    expect(shown()).toEqual(before);
    await picture();
    expect(shown()).toHaveLength(before.length + 20);
  });

  it('what else is done meanwhile does not put it off, and is in it', async () => {
    await page.act(() => void arrive(20));
    await page.act(() => st().updateLayer(TOP, (l) => void (l.name = 'Renamed')));
    await picture();
    expect(shown().filter((id) => id.startsWith('new'))).toHaveLength(20);
    expect(page.find((p) => typeof p['aria-label'] === 'string' && p['aria-label'].startsWith('Renamed')).length).toBeGreaterThan(0);
  });

  it('another page or another card never waits: nothing of the old list may stay', () => {
    const list = (...ids: string[]): ListView => ({ layers: ids.map((id) => ({ id })) as Layer[] }) as ListView, many = Array.from({ length: 30 }, (_, i) => `n${i}`);
    expect(manyJoined(list('a', 'b'), list('a', 'b', ...many))).toBe(true);
    expect(manyJoined(list('a', 'b'), list('a', ...many))).toBe(false);
    expect(manyJoined(list('a', 'b'), list(...many))).toBe(false);
    expect(manyJoined(list(), list(...many))).toBe(false);
    expect(manyJoined(list('a'), list('a', 'b'))).toBe(false);
  });
});
