/**
 * A closed menu asks nothing: the bar with its six menus closed has only the few questions of what is always seen (the card's name, whether
 * there is something to undo), and nothing of it is drawn anew in a drag. An open menu follows the card. The keys work with every menu closed.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../ai/useAiStatus', () => ({ useAiStatus: () => ({ state: 'offline', health: null, checkedAt: 0, message: '' }) }));

import { useStore } from '../../../state/store';
import { useMenuUi } from '../menuStore';
import { crowdedCard, TOP } from '../../panels/__tests__/crowdedCard';
import { mountCounted, textIn, type CountedPage } from '../../panels/__tests__/standInPage';

const st = () => useStore.getState();
let page: CountedPage;
const move = () => st().updateLayer(TOP, (l) => void (l.transform.x += 5), { coalesce: 'move' });
const open = (id: string | null) => page.act(() => useMenuUi.getState().setOpenMenu(id));

beforeAll(async () => {
  // (a clock that goes on only when the test says so)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  page = await mountCounted(async () => {
    const { MenuBar } = await import('../MenuBar');
    return <MenuBar />;
  });
}, 30_000);
afterAll(() => (vi.useRealTimers(), page.unmount()));
beforeEach(async () => {
  await open(null);
  await page.act(() => {
    st().setProject(crowdedCard(), { savedName: 'Crowded' });
    st().select([TOP]);
    move();
  });
  await page.act(() => vi.advanceTimersByTimeAsync(200)); // (a menu on its way out has gone)
  page.resetAsked();
  page.zero();
});

describe('the menu bar on a crowded card', () => {
  it('closed: a handful of questions at a change, and nothing drawn', async () => {
    for (let i = 0; i < 10; i++) await page.act(move);
    expect(page.asked()).toBeGreaterThan(0);
    expect(page.asked()).toBeLessThanOrEqual(12);
    expect([...page.drawn.keys()]).toEqual([]);
  });

  it('undo and redo draw their two buttons, not the menus', async () => {
    await page.count(() => st().undo());
    expect(page.drawn.get('UndoButtons')).toBe(1);
    for (const n of ['MenuBar', 'TopMenu', 'OpenMenu']) expect(page.drawn.get(n), n).toBeUndefined();
  });

  it('one that is open is up to date and follows the card', async () => {
    const entry = (label: string) => page.find((p, n) => String(p.className).startsWith('pk-menu-item') && textIn(n).startsWith(label))[0];
    await open('edit');
    expect(entry('Undo Edit')).toBeDefined();
    expect(page.propsOf(entry('Delete')).disabled).toBeFalsy();
    await page.act(() => st().select([]));
    expect(page.propsOf(entry('Delete')).disabled).toBe(true);
    await page.act(() => st().undo());
    expect(entry('Undo Edit')).toBeUndefined();
    expect(entry('Redo Edit')).toBeDefined();
  });

  it('the keys work with every menu closed', async () => {
    const x = () => st().project.layers.at(-1)!.transform.x, was = x();
    const key = (k: string, more = {}) => page.act(() => void page.fire('keydown', { key: k, code: `Key${k.toUpperCase()}`, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, repeat: false, ...more }));
    await key('z');
    expect(x()).toBe(was - 5);
    await key('y');
    expect(x()).toBe(was);
    await page.act(() => void page.fire('keydown', { key: 'v', code: 'KeyV', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false }));
    expect(useMenuUi.getState().openMenu).toBe('view');
  });
});
