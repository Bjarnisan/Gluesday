/** What lies on the table when the card is looked at from the side: painted in steps, one at a time, made ready before the look begins, and always the newest in the end. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DeskScene } from '../types';

const seen = vi.hoisted(() => ({ made: [] as string[], views: [] as (string | undefined)[], steps: 3, busy: false, told: [] as (() => void)[] }));
vi.mock('../../engine/Engine', () => { const view: { desk?: unknown } = {}; return { engine: { builder: { isBusy: () => seen.busy, onStatus: (f: () => void) => (seen.told.push(f), () => void seen.told.splice(seen.told.indexOf(f), 1)) }, getView: () => view, setView: (v: { desk?: { version: string } }) => { Object.assign(view, v); seen.views.push(v.desk?.version); } } }; });
vi.mock('../ui/deskTop', () => ({ deskTopSteps: function* (_v: string, scene: DeskScene) { const name = `${scene.scraps.length} scraps`; seen.made.push(name); for (let n = 0; n < seen.steps; n++) yield; return { version: name }; } }));
vi.mock('../ui/DeskLayer', () => ({ deskViewOf: () => ({ light: { dir: [0, 0, 1] } }) }));
vi.mock('../../papermill/ui/DeskPaper', () => ({ paint: () => undefined }));

import { act, useState } from 'react';
import { useFakeDom } from '../../quick/__tests__/fakeDom';
import { engine } from '../../engine/Engine';
import { useRenderMode } from '../../state/renderMode';
import { deskReady } from '../ready';
import { useTiltedDesk } from '../ui/useTiltedDesk';

const table = (n: number): DeskScene => ({ card: { w: 100, h: 100 }, clearMm: 5, hand: 'right', scraps: Array.from({ length: n }, () => ({ paper: {} })) }) as unknown as DeskScene;
function Desk({ tilted, scene }: { tilted: boolean; scene: DeskScene }): null { useTiltedDesk(tilted, scene, undefined); return null; }
const turns = async (n = 40): Promise<void> => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
/** One mounting; what it shows is changed from outside. */
let dom: ReturnType<typeof useFakeDom>, put: ((p: { tilted: boolean; scene: DeskScene }) => void) | null = null;
function Held({ first }: { first: { tilted: boolean; scene: DeskScene } }) { const [p, set] = useState(first); put = set; return <Desk {...p} />; }
const show = async (tilted: boolean, scene: DeskScene): Promise<void> => { if (put) await act(async () => put!({ tilted, scene })); else await dom.mount(<Held first={{ tilted, scene }} />); };
beforeEach(() => { Object.assign(seen, { made: [], views: [], steps: 3, busy: false, told: [] }); put = null; engine.setView({ desk: undefined }); seen.views.length = 0; dom = useFakeDom(); (document as unknown as { querySelector: unknown }).querySelector = () => null; });
afterEach(async () => { await dom.done(); vi.restoreAllMocks(); });
/** A clock by which nothing is done at once. */
const slowly = (): void => { let t = 0; vi.spyOn(performance, 'now').mockImplementation(() => (t += 100)); };

it('a few scraps are there at once', async () => {
  await show(true, table(2));
  expect([seen.views.at(-1), useRenderMode.getState().deskComing]).toEqual(['2 scraps', false]);
});

it('many come in steps; what lands meanwhile comes with the next, not one painting for each', async () => {
  slowly();
  seen.steps = 60;
  await show(true, table(1));
  expect(useRenderMode.getState().deskComing, 'the eye waits for it').toBe(true);
  for (let n = 2; n <= 30; n++) await show(true, table(n));
  await turns(400);
  expect(seen.views.at(-1)).toBe('30 scraps');
  expect(useRenderMode.getState().deskComing).toBe(false);
  expect(seen.made.length).toBeLessThan(15);
  // (and none is taken away while the next is made)
  expect(seen.views.slice(seen.views.findIndex(Boolean))).not.toContain(undefined);
});

it('made ready beside the straight view, it is there when the look begins; of another table it is made again', async () => {
  slowly();
  const scene = table(4);
  await show(false, scene);
  await deskReady();
  expect([seen.made, seen.views.filter(Boolean)]).toEqual([['4 scraps'], []]);
  await show(true, scene);
  expect([seen.made.length, seen.views.at(-1)]).toEqual([1, '4 scraps']);
  await show(false, scene);
  expect(seen.views.at(-1)).toBeUndefined();
  await deskReady();
  await show(true, table(5));
  await turns();
  expect(seen.views.at(-1)).toBe('5 scraps');
});

it('while pieces are still being made the table that is there stays; it is painted once, when the last has come', async () => {
  slowly();
  await show(true, table(1));
  await turns();
  seen.busy = true;
  for (let n = 2; n <= 6; n++) { await show(true, table(n)); await turns(); seen.told.forEach((f) => f()); }
  expect([seen.made, seen.views.at(-1)]).toEqual([['1 scraps'], '1 scraps']);
  seen.busy = false;
  await act(async () => [...seen.told].forEach((f) => f()));
  await turns();
  expect([seen.made, seen.views.at(-1), seen.told]).toEqual([['1 scraps', '6 scraps'], '6 scraps', []]);
});

it('a look that begins while pieces are being made does not wait for them', async () => {
  seen.busy = true;
  await show(true, table(3));
  await turns();
  expect(seen.views.at(-1)).toBe('3 scraps');
});
