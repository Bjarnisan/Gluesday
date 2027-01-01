/** A list that flies under the hand makes no row whole, and all that is in sight as soon as it has landed (listWindow.ts); the small pictures of the other rows (farThumbs.ts). */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../ai/sources', () => ({ useThumb: () => null })); // (thumbnails come from IndexedDB)

import { engine } from '../../../engine/Engine';
import { useStore } from '../../../state/store';
import { farThumb } from '../farThumbs';
import { FAST_PX, LANDED_MS, ROW_PX } from '../listWindow';
import { crowdedCard, TOP } from './crowdedCard';
import { mountCounted, type CountedPage, type PageNode } from './standInPage';

const st = () => useStore.getState();
let page: CountedPage;
const list = (): PageNode => page.find((p) => p.role === 'tree')[0];
const wait = (ms: number): Promise<void> => page.act(() => new Promise((ok) => setTimeout(ok, ms)));
const roll = (to: number): Promise<void> =>
  page.act(() => {
    list().scrollTop = to;
    (page.propsOf(list()).onScroll as () => void)();
  });
const whole = (): number => (page.drawn.get('WholeLayerRow') ?? 0) + (page.drawn.get('WholeGroupRow') ?? 0);
/** The rows that are whole, by their place. */
const wholeAt = (): number[] => {
  const all = page.find((p) => !!p['data-node-id'] && !!p.role);
  return all.flatMap((n, i) => (String(page.propsOf(n).className).startsWith('lp-row') ? [i] : []));
};
const sight = (top: number): number[] => Array.from({ length: Math.floor(400 / ROW_PX) }, (_, i) => Math.ceil(top / ROW_PX) + i);

beforeAll(async () => {
  st().setProject(crowdedCard(), { savedName: 'Crowded' });
  page = await mountCounted(async () => {
    const { LayersPanel } = await import('../LayersPanel');
    return <LayersPanel />;
  });
}, 30_000);
afterAll(() => page.unmount());
beforeEach(async () => {
  await page.act(() => st().select([TOP]));
  await roll(0);
  await wait(4 * LANDED_MS);
  page.zero();
});

describe('the list', () => {
  it('rolled by hand in small steps: every row in sight is whole in the very picture', async () => {
    for (let top = 0; top < 2400; top += Math.floor(FAST_PX) - 1) {
      await roll(top);
      for (const i of sight(top)) expect(wholeAt(), `at ${top}`).toContain(i);
    }
  });

  it('flying: no row is made whole on the way, and it lands with whole rows in sight and beyond', async () => {
    for (let top = 400; top <= 6000; top += 400) await roll(top);
    expect(whole()).toBe(0);
    await wait(LANDED_MS + 20);
    for (const i of sight(6000)) expect(wholeAt()).toContain(i);
    await wait(2 * LANDED_MS);
    const at = wholeAt().filter((i) => i > 20);
    expect(at[0]).toBeLessThanOrEqual(6000 / ROW_PX - 3);
    expect(at.at(-1)).toBeGreaterThanOrEqual((6000 + 400) / ROW_PX + 3);
  });

  it('a hand that only trembles does not keep it in the air', async () => {
    await roll(3000);
    for (let i = 1; i <= 8; i++) {
      await roll(3000 + (i % 2) * 8);
      await wait(LANDED_MS / 3);
    }
    for (const i of sight(3000)) expect(wholeAt()).toContain(i);
  });

  it('after it has landed a small step is followed at once again', async () => {
    await roll(5000);
    await wait(4 * LANDED_MS);
    await roll(5100);
    for (const i of sight(5100)) expect(wholeAt()).toContain(i);
  });
});

describe('the small pictures of rows far from sight', () => {
  it('are drawn when there is time, once each, and again when the piece is cut anew; one ear at the builder for all', async () => {
    const status = vi.spyOn(engine.builder, 'getStatus').mockReturnValue({ building: 0 }), ears: ((id: string) => void)[] = [], listen = vi.spyOn(engine.builder, 'onBuilt').mockImplementation(((fn: (id: string) => void) => (ears.push(fn), () => void ears.splice(ears.indexOf(fn), 1))) as never);
    // (the list's own rows have theirs: these are asked for after them)
    await page.unmount();
    const drawn: string[] = [], offs = Array.from({ length: 30 }, (_, i) => farThumb(`p${i}`, () => void drawn.push(`p${i}`)));
    expect(drawn).toEqual([]);
    await vi.waitFor(() => expect(drawn).toHaveLength(30));
    expect(new Set(drawn).size).toBe(30);
    expect(listen).toHaveBeenCalledTimes(1);
    drawn.length = 0;
    ears[0]('p7');
    ears[0]('somebody else');
    await vi.waitFor(() => expect(drawn).toEqual(['p7']));
    offs[7]();
    drawn.length = 0;
    ears[0]('p7');
    ears[0]('p8');
    await vi.waitFor(() => expect(drawn).toEqual(['p8']));
    // (not while pieces are being cut: a slider that cuts them all anew would have each drawn over and over)
    drawn.length = 0;
    status.mockReturnValue({ building: 3 });
    for (let i = 0; i < 5; i++) ears[0]('p9');
    await new Promise((ok) => setTimeout(ok, 600));
    expect(drawn).toEqual([]);
    status.mockReturnValue({ building: 0 });
    await vi.waitFor(() => expect(drawn).toEqual(['p9']));
    for (const off of offs) off();
    expect(ears).toHaveLength(0);
    listen.mockRestore();
    status.mockRestore();
  });
});
