/** "Open your last card?" on the screen: it costs the start no request, and what comes later comes into it. */
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { textOf, useFakeDom } from '../../../quick/__tests__/fakeDom';

const h = vi.hoisted(() => {
  const kept = new Map([['gluesday.lastCard', JSON.stringify({ kind: 'saved', name: 'Trees', at: 0 })]]);
  const g = globalThis as Record<string, unknown>;
  g.localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  g.location = { search: '', href: 'http://127.0.0.1/' };
  return { calls: [] as string[], frames: [] as (() => void)[], keys: new Map<string, (e: unknown) => void>() };
});
vi.mock('../../kit', async () => {
  const { createElement } = await import('react');
  type P = { children?: React.ReactNode; onClick?: () => void; text?: string };
  return { Button: (p: P) => createElement('button', { type: 'button', onClick: p.onClick }, p.children), CutoutTitle: (p: P) => createElement('h2', null, p.text), Panel: (p: P) => createElement('section', null, p.children) };
});
vi.mock('../../project/overlays', () => ({ timeAgo: (t: number) => `at ${t}`, toast: vi.fn(), confirmBox: vi.fn(), askText: vi.fn() }));

import { askAboutLastCard, useLastCard } from '../../../project/lastCardQuestion';
import { LastCardQuestion } from '../LastCardQuestion';

let dom: ReturnType<typeof useFakeDom>;
beforeEach(() => {
  dom = useFakeDom();
  vi.stubGlobal('fetch', (url: string) => {
    h.calls.push(url);
    return Promise.resolve(new Response(JSON.stringify({ projects: [{ name: 'Trees', updatedAt: 1_700_000_000_000, size: 5 }] }), { headers: { 'content-type': 'application/json' } }));
  });
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => h.frames.push(f));
  vi.stubGlobal('addEventListener', (k: string, f: (e: unknown) => void) => void h.keys.set(k, f));
  vi.stubGlobal('removeEventListener', () => {});
  (document as unknown as { querySelector: () => null }).querySelector = () => null;
});
afterEach(async () => {
  await dom.done();
  vi.unstubAllGlobals();
});

const text = (): string => dom.find((_, n) => ['h2', 'strong', 'button'].includes(n.tag)).map((p) => textOf(p.children)).join(' | ');
const frame = (): Promise<void> => act(async () => { for (const f of h.frames.splice(0)) f(); for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });

it('asks the helper for nothing until it has been on the screen, then for the list only; Escape ends it', async () => {
  await askAboutLastCard();
  expect(h.calls).toEqual([]);
  await dom.mount(<LastCardQuestion />);
  expect(text()).toBe('Open your last card? | Trees | Open it | Start something new | My cards');
  expect(h.calls).toEqual([]);
  await frame(); // (the frame it is drawn in)
  expect(h.calls).toEqual([]);
  await frame();
  expect(h.calls).toEqual(['/api/projects']);
  // the picture is the saved card's own, asked for by the picture itself and by its date
  expect(dom.find((_, n) => n.tag === 'img').map((p) => p.src)).toEqual(['/api/projects/Trees/thumbnail?t=1700000000000']);
  expect(dom.find((p) => textOf(p.children) === 'Last changed at 1700000000000').length).toBeGreaterThan(0);
  const e = { key: 'Escape', defaultPrevented: false, preventDefault: vi.fn() };
  await act(async () => h.keys.get('keydown')!(e));
  expect(e.preventDefault).toHaveBeenCalled();
  expect(useLastCard.getState()).toEqual({ waiting: false, ask: null, answered: true });
  expect(text()).toBe('');
});
