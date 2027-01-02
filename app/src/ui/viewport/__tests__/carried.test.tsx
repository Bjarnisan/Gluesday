/**
 * The outline of what is moved is not drawn again at each step: the sheet it lies on goes along (Overlay.tsx Carried), held by two animations that
 * stand still (Spot.tsx). A `transform` that changes instead has the browser put the whole page together again.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../Spot', async (real) => ({ ...(await real<object>()), canHold: () => true }));
vi.mock('../EngineCanvas', () => ({ EngineCanvas: () => null }));
vi.mock('../../../desk/ui/DeskLayer', () => ({ DeskLayer: () => null }));
vi.mock('../../../fx/overlay/DeleteFx', () => ({ DeleteFx: () => null }));
vi.mock('../../../glitter/ui/BlowFx', () => ({ BlowFx: () => null }));
vi.mock('../../../papermill/ui/DeskPaper', () => ({ DeskPaper: () => null }));
vi.mock('../../../desk/ui/DeskBroom', () => ({ DeskBroom: () => null }));

import { engine } from '../../../engine/Engine';
import { useStore } from '../../../state/store';
import { crowdedCard, TOP } from '../../panels/__tests__/crowdedCard';
import { mountCounted, type CountedPage, type PageNode } from '../../panels/__tests__/standInPage';

const st = () => useStore.getState();
interface Held { frames: Record<string, string>[]; currentTime: number; paused: boolean }
let page: CountedPage;
const line = (): string => String(page.find((p) => p.className === 'vp-sel-line').map((n) => page.propsOf(n).transform));
/** Where the sheet is held, px: what the two animations say at the time they stand at. */
const sheet = (): number[] => {
  const held = (page.find((p) => p.className === 'vp-overlay vp-carried')[0] as PageNode & { held: Held[] }).held;
  expect(held).toHaveLength(2);
  expect(held.every((a) => a.paused)).toBe(true);
  return held.map((a) => { const [from, to] = a.frames.map((f) => parseFloat((f.transform ?? f.translate).match(/-?\d+(?=px)/)![0])); return from + ((to - from) * a.currentTime) / 40000; });
};

beforeAll(async () => {
  Object.assign(globalThis, { location: { search: '' } });
  const Real = globalThis.Element;
  Object.assign(globalThis, { Element: class { animate() {} } });
  st().setProject({ ...crowdedCard(), editMode: 'dry-fit' }, { savedName: 'Crowded' });
  const ring: [number, number][] = [[10, 10], [110, 10], [110, 110], [10, 110]];
  vi.spyOn(engine.builder, 'latest').mockReturnValue({ version: 'v', buildScale: 1, pieces: [{ x: 0, y: 0, width: 120, height: 120, pad: 10, rings: [ring] }] } as never);
  for (const k of ['attach', 'setView', 'setProject'] as const) vi.spyOn(engine, k).mockImplementation(() => {});
  page = await mountCounted(async () => {
    const make = document.createElement.bind(document);
    document.createElement = document.createElementNS = ((...a: string[]) => {
      const n = make(a.at(-1)!) as unknown as { held: Held[]; animate: unknown };
      n.held = [];
      n.animate = (frames: Held['frames']) => { const a = { frames, currentTime: 0, paused: false, pause: () => void (a.paused = true), cancel: () => {} }; n.held.push(a); return a; };
      return n;
    }) as never;
    const { Viewport } = await import('../Viewport');
    return <Viewport />;
  });
  return () => Object.assign(globalThis, { Element: Real });
}, 30_000);
afterAll(async () => {
  await page.unmount();
  vi.restoreAllMocks();
  delete (globalThis as { location?: unknown }).location;
});
beforeEach(async () => {
  await page.act(() => {
    st().setProject({ ...crowdedCard(), editMode: 'dry-fit' }, { savedName: 'Crowded' });
    st().setUi({ zoom: 0.5, panX: 0, panY: 0 });
    st().select([TOP]);
  });
  await page.act(() => new Promise((r) => setTimeout(r, 160)));
});
const step = (dx: number, dy = 0) => page.act(() => st().updateLayer(TOP, (l) => void ((l.transform.x += dx), (l.transform.y += dy)), { label: 'Move', coalesce: 'm' }));
const rest = () => page.act(() => new Promise((r) => setTimeout(r, 160)));

describe('the outline of a piece that is moved', () => {
  it('goes along on its sheet, by whole px, and is drawn where it is once it lies still', async () => {
    const was = line();
    expect(sheet()).toEqual([0, 0]);
    for (let i = 1; i < 6; i++) {
      await step(8, -4);
      expect(line()).toBe(was);
      expect(sheet()).toEqual([4 * i, -2 * i]);
    }
    await rest();
    expect(sheet()).toEqual([0, 0]);
    const now = line(), [x0, y0] = was.match(/-?[\d.]+/g)!.slice(4).map(Number), [x1, y1] = now.match(/-?[\d.]+/g)!.slice(4).map(Number);
    expect([x1 - x0, y1 - y0].map((v) => +v.toFixed(2))).toEqual([20, -10]);
  });

  it('is never more than 0.4 px beside its piece: where whole px are further off, it is drawn there', async () => {
    const was = line();
    await step(2.7); // (1.35 px: on a whole one 0.35 beside it)
    expect([line(), ...sheet()]).toEqual([was, 1, 0]);
    await step(0.3); // (1.5 px)
    expect(line()).not.toBe(was);
    expect(sheet()).toEqual([0, 0]);
  });

  it.each([
    ['turned', () => st().updateLayer(TOP, (l) => void (l.transform.rotation += 0.1))],
    ['made larger', () => st().updateLayer(TOP, (l) => void (l.transform.scale *= 1.2))],
    ['the view zoomed', () => st().setUi({ zoom: 0.8 })],
    ['locked', () => st().updateLayer(TOP, (l) => void (l.locked = true))],
    ['another piece picked', () => st().select([st().project.layers.at(-2)!.id])],
  ] as [string, () => void][])('%s on the way: drawn anew at once', async (_, change) => {
    await step(8);
    expect(sheet()[0]).not.toBe(0);
    const was = line(), look = () => page.find((p) => String(p.className).startsWith('vp-sel ')).map((n) => page.propsOf(n).className).join();
    const before = `${was} ${look()}`;
    await page.act(change);
    expect(sheet()).toEqual([0, 0]);
    expect(`${line()} ${look()}`).not.toBe(before);
  });
});

describe('the box with the handles and the line along the piece while a knob in the properties is pulled', () => {
  const box = (): number => page.find((p) => String(p.className).startsWith('vp-handles')).length;
  const along = (): number => page.find((p) => p.className === 'vp-sel-line').length;
  const knob = (inside: boolean) => ({ closest: (q: string) => (inside && q === '.rp-props' ? {} : null) }) as unknown as Element;
  it('are away from the second step on, and back when the hand lets go', async () => {
    const { gripped, stepped, isPulled } = await import('../../kit/pulled');
    expect([box(), along()]).toEqual([1, 1]);
    await page.act(() => (gripped(knob(true)), stepped()));
    expect([box(), along()]).toEqual([1, 1]); // (a click on the strip: one step)
    await page.act(() => stepped());
    expect([box(), along()]).toEqual([0, 0]);
    for (const end of ['pointerup', 'pointercancel', 'blur']) {
      await page.act(() => void page.fire(end));
      expect([end, box(), along(), isPulled()]).toEqual([end, 1, 1, false]);
      await page.act(() => (gripped(knob(true)), stepped(), stepped()));
      expect([box(), along()]).toEqual([0, 0]);
    }
    await page.act(() => void page.fire('pointerup'));
  });
  it('stays for keys, and for a knob that is not about a piece', async () => {
    const { gripped, stepped } = await import('../../kit/pulled');
    await page.act(() => (stepped(), stepped(), stepped()));
    expect(box()).toBe(1);
    await page.act(() => (gripped(knob(false)), stepped(), stepped()));
    expect(box()).toBe(1);
  });
});

it('a sign goes along by whole px of the screen, and lies to the fraction of one once it is still', async () => {
  const { Spot } = await import('../Spot');
  const sign = () => page.find((p, n) => String(n.nodeName) === 'DIV' && p.className === 'vp-sign-at')[0] as PageNode & { held: Held[]; style: Record<string, string> };
  const at = () => [...sign().held.map((a) => a.currentTime - 20000), sign().style.left, sign().style.top];
  const { createRoot } = await import('react-dom/client'), root = createRoot(page.container.children[0] as never);
  Object.assign(globalThis, { devicePixelRatio: 2 });
  const show = (x: number, y: number) => page.act(() => root.render(<Spot x={x} y={y}>12 mm</Spot>));
  await show(10.2, 20);
  expect(at()).toEqual([0, 0, '10.2px', '20px']);
  await show(30.6, -4);
  expect(at()).toEqual([20.5, -24, '10.2px', '20px']);
  await rest();
  expect(at()).toEqual([0, 0, '30.6px', '-4px']);
  await page.act(() => root.unmount());
  delete (globalThis as { devicePixelRatio?: number }).devicePixelRatio;
});
