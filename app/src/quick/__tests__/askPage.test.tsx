/** "How do you want to start?" (AskPage.tsx): shown by itself before the program is there, and nothing of it moves when that comes. */
import { renderToString } from 'react-dom/server';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ load: vi.fn(async () => {}), startNew: vi.fn() }));
vi.mock('../../engine/early', () => ({ startEarly: () => {} }));
vi.mock('../../ui/App', () => ({ QuickApp: { load: h.load } }));
vi.mock('../../ui/viewport/LastCardQuestion', () => ({ aboutLastCard: () => 'Last changed yesterday', LastCardPicture: () => null, useLastCardCheck: () => {} }));
vi.mock('../../project/lastCardQuestion', () => {
  // (the server's renderer takes a store's first state, so this one is a plain value)
  const now = { s: {} as object };
  return { useLastCard: Object.assign((pick: (s: object) => unknown) => pick(now.s), { setState: (s: object) => (now.s = s) }), openLastCard: () => {}, startNew: h.startNew };
});

import { useLastCard } from '../../project/lastCardQuestion';
import { getUiTheme } from '../../ui/theme/themes';
import * as rest from '../AskLast';
import { AskPage, type AskMore } from '../AskPage';
import { T } from '../text';
import { useQuickEntry } from '../view';
import { textOf, useFakeDom } from './fakeDom';

const store = new Map<string, string>(), theme = getUiTheme('kraft'), card = { kind: 'saved' as const, name: 'For Ada', at: 5 };
const state = (s: { waiting: boolean; ask: object | null }): void => useLastCard.setState(s as never);
beforeEach(() => {
  store.clear();
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  state({ waiting: true, ask: null });
});
afterEach(() => vi.unstubAllGlobals());
const html = (more: AskMore | null): string => renderToString(<AskPage theme={theme} choose={() => {}} more={more} />);
/** What has a place on the page: without what may be pressed, and without the words that have their room kept. */
const places = (s: string): string => s.replace(/ disabled=""/g, '').replace('Last changed yesterday', '');

describe('the first page', () => {
  it('a new browser: the same before and after the program is there', () => {
    expect(html(null)).toBe(html(rest));
    expect(html(null)).not.toContain('q-last');
  });

  it('with a last card: its row is there from the beginning, takes no press yet, and stays where it is', () => {
    store.set('gluesday.lastCard', JSON.stringify(card));
    const first = html(null), waits = html(rest);
    expect(first).toContain('For Ada');
    expect(first.match(/ disabled=""/g)).toHaveLength(2);
    expect(places(waits)).toBe(places(first));
    state({ waiting: false, ask: { card, picture: null, opening: false, helper: null } });
    const ready = html(rest);
    expect(ready).not.toContain(' disabled=""');
    expect(places(ready)).toBe(places(first));
    state({ waiting: false, ask: null }); // (it turned out to be gone)
    expect(html(rest)).not.toContain('q-last');
  });

  it('a press before the program is there is taken, and the page says that it waits', async () => {
    const dom = useFakeDom(), choose = vi.fn();
    await dom.mount(<AskPage theme={theme} choose={choose} more={null} />);
    const button = dom.find((p, n) => n.tag === 'button' && textOf(p.children).includes(T.askFull));
    expect(button).toHaveLength(1);
    await act(async () => void button[0].onClick());
    expect(choose).toHaveBeenCalledWith('full');
    expect(dom.find((p) => String(p.className).includes('is-waiting'))).toHaveLength(1);
    await dom.done();
  });

  it('the quick card is shown only when its own program is there: no empty page between', async () => {
    let come = (): void => {};
    h.load.mockImplementationOnce(() => new Promise<void>((r) => (come = r)));
    useQuickEntry.setState({ view: 'ask' });
    const begun = rest.begin('quick');
    await Promise.resolve();
    expect(useQuickEntry.getState().view).toBe('ask');
    come();
    await begun;
    expect([useQuickEntry.getState().view, store.get('gluesday.startView'), h.startNew.mock.calls.length]).toEqual(['quick', 'quick', 1]);
  });
});
