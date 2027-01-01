/**
 * What of the card view is drawn at a step of a drag: the outline with the picture (Overlay), and nothing that does not show the piece moving. The
 * picture itself is not looked at here: the engine only hears which card it is to draw, and it hears it when the outline is there already.
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const heard = vi.hoisted(() => ({ order: [] as string[] }));
vi.mock('../EngineCanvas', () => ({ EngineCanvas: () => null }));
vi.mock('../../../desk/ui/DeskLayer', () => ({ DeskLayer: () => null }));
vi.mock('../../../fx/overlay/DeleteFx', () => ({ DeleteFx: () => null }));
vi.mock('../../../glitter/ui/BlowFx', () => ({ BlowFx: () => null }));
vi.mock('../../../papermill/ui/DeskPaper', () => ({ DeskPaper: () => null }));
vi.mock('../../../desk/ui/DeskBroom', () => ({ DeskBroom: () => null }));

import { engine } from '../../../engine/Engine';
import { useStore } from '../../../state/store';
import { crowdedCard, TOP } from '../../panels/__tests__/crowdedCard';
import { mountCounted, type CountedPage } from '../../panels/__tests__/standInPage';

const st = () => useStore.getState();
let page: CountedPage;
const at = () => st().project.layers.at(-1)!.transform.x;
/** Where the outline of the picked piece is drawn. */
const outline = () => String(page.find((p) => p.className === 'vp-sel-line').map((n) => page.propsOf(n).transform));

beforeAll(async () => {
  Object.assign(globalThis, { location: { search: '' } });
  st().setProject({ ...crowdedCard(), editMode: 'dry-fit' }, { savedName: 'Crowded' });
  // (one square of paper for every piece: enough for an outline)
  const ring: [number, number][] = [[10, 10], [110, 10], [110, 110], [10, 110]];
  vi.spyOn(engine.builder, 'latest').mockReturnValue({ version: 'v', buildScale: 1, pieces: [{ x: 0, y: 0, width: 120, height: 120, pad: 10, rings: [ring] }] } as never);
  vi.spyOn(engine, 'attach').mockImplementation(() => {});
  vi.spyOn(engine, 'setView').mockImplementation(() => {});
  vi.spyOn(engine, 'setProject').mockImplementation((p) => void heard.order.push(`${p.layers.at(-1)!.transform.x} ${page ? outline() : ''}`));
  page = await mountCounted(async () => {
    const { Viewport } = await import('../Viewport');
    return <Viewport />;
  });
}, 30_000);
afterAll(async () => {
  await page.unmount();
  vi.restoreAllMocks();
  delete (globalThis as { location?: unknown }).location;
});
beforeEach(async () => {
  await page.act(() => {
    st().setProject({ ...crowdedCard(), editMode: 'dry-fit' }, { savedName: 'Crowded' });
    st().select([TOP]);
  });
  heard.order.length = 0;
  page.zero();
});

const step = () => page.act(() => st().updateLayer(TOP, (l) => void (l.transform.x += 5), { label: 'Move', coalesce: 'm' }));

it('a step of a drag draws the outline, and none of the layers that show nothing of it', async () => {
  for (let i = 0; i < 10; i++) await step();
  expect(page.drawn.get('Overlay') ?? page.drawn.get('OverlayImpl')).toBe(10);
  for (const n of ['LayersOnCard', 'Surfaces', 'Corners', 'DeskLayer', 'DeleteFx', 'BlowFx', 'DrawSurface', 'PointSurface', 'PinchSurface', 'WritingSketch', 'HandsAtWork', 'MoveSign', 'ViewControls', 'BehindNote', 'DeskBroom', 'DeskPaper', 'OrbitLayer', 'EngineStatusOverlay'])
    expect(page.drawn.get(n), n).toBeUndefined();
});

it('the outline and the piece go together: when the engine hears of a step, the outline is where the piece will be', async () => {
  const seen = new Set<string>();
  for (let i = 0; i < 5; i++) {
    await step();
    expect(heard.order).toHaveLength(i + 1);
    expect(heard.order[i]).toBe(`${at()} ${outline()}`);
    seen.add(outline());
  }
  expect(seen.size).toBe(5);
});
