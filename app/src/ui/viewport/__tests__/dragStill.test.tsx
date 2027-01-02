/**
 * What lies beside the picture and shows nothing of a piece that moves: the desk with its scraps, the version line, the strip of pages, the note of the
 * little sibling. A drag draws none of them; what they do show draws them, once; and the scraps go with the view in the same step.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const painted = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../../desk/ui/paint2d', () => ({
  DeskPaint2D: class {
    paint(): void {
      painted.n++;
    }
    dispose(): void {}
  },
}));
const pictures = vi.hoisted(() => ({ made: 0 }));
vi.mock('../../panels/historyEngine', () => ({ createLivePreviewEngine: () => ({ render: async () => (pictures.made++, {}), dispose() {} }) }));
const looked = vi.hoisted(() => ({ older: false, asked: 0 }));
vi.mock('../../../project/newestLook', async (real) => ({ ...(await real<object>()), hasOlderLook: () => (looked.asked++, looked.older) }));

import { engine } from '../../../engine/Engine';
import { foldCard } from '../../../model/pages';
import type { Project } from '../../../model/types';
import { useSibling } from '../../../sibling/choice';
import { useStore } from '../../../state/store';
import { crowdedCard, TOP } from '../../panels/__tests__/crowdedCard';
import { mountCounted, textIn, type CountedPage } from '../../panels/__tests__/standInPage';

const st = () => useStore.getState();
let page: CountedPage;
// (a clock of its own, which goes on only when the test says so: on a busy computer a drag took so long that the card rested in the middle of it)
const wait = (ms: number) => page.act(() => vi.advanceTimersByTimeAsync(ms));
/** Until so many more small pictures of pages are there, and drawn. (They come one by one after a pause, pageThumbs.ts: four of them took just as long as the 1.1 s waited here before, and
 *  on a busy computer the last one was made together with that of the piece that moved.) */
async function untilMade(more: number): Promise<void> {
  const goal = pictures.made + more;
  for (let i = 0; i < 400 && pictures.made < goal; i++) await wait(25);
  expect(pictures.made).toBe(goal);
  await wait(25);
}
const ALL = ['DeskLayer', 'VersionLine', 'PageStrip', 'SiblingNote'];
const drawn = () => ALL.filter((n) => page.drawn.get(n));
const open = (p: Project) => page.act(() => st().setProject(p, { savedName: 'Crowded' }));
const deskCanvas = () => page.find((p) => p['data-testid'] === 'desk-canvas')[0];

/** Sixty steps of a drag, 8 ms apart and held open as one, and the rest after it. */
async function drag(): Promise<void> {
  for (let i = 0; i < 60; i++) {
    await page.act(() => st().updateLayer(TOP, (l) => void (l.transform.x += 2), { label: 'Move', coalesce: 'm' }));
    await wait(8);
  }
  await wait(320);
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  st().setProject(crowdedCard(), { savedName: 'Crowded' });
  const ring: [number, number][] = [[10, 10], [310, 10], [310, 310], [10, 310]];
  vi.spyOn(engine.builder, 'latest').mockReturnValue({ version: 'v', buildScale: 1, pieces: [{ key: 'p0', x: 0, y: 0, width: 320, height: 320, pad: 10, rings: [ring] }] } as never);
  page = await mountCounted(async () => {
    const { DeskLayer } = await import('../../../desk/ui/DeskLayer');
    const { VersionLine } = await import('../../version/VersionLine');
    const { PageStrip } = await import('../../pages/PageStrip');
    const { SiblingNote } = await import('../../../sibling/SiblingNote');
    return (
      <div>
        <DeskLayer />
        <SiblingNote />
        <PageStrip />
        <VersionLine />
      </div>
    );
  });
}, 30_000);
afterAll(async () => {
  vi.useRealTimers();
  await page.unmount();
  vi.restoreAllMocks();
});
beforeEach(async () => {
  looked.older = false;
  await page.act(() => useSibling.setState({ fresh: [] }));
  await open({ ...crowdedCard(), editMode: 'dry-fit' });
  await page.act(() => st().removeLayers(['s60', 's61'])); // (two pieces thrown onto the desk)
  // (they come there one picture after the card, desk/ui/follows.ts, which `act` shows when it ends; and then they fall)
  await wait(40);
  await wait(320);
  page.zero();
  looked.asked = 0;
});

describe('a drag', () => {
  it('draws none of them on a card with scraps on the desk; whether the card is an old one is asked once, when it rests', async () => {
    expect(st().project.desk!.events.length).toBeGreaterThan(0);
    await drag();
    expect(drawn()).toEqual([]);
    expect(looked.asked).toBe(1);
  });

  it('nor on a card that opens, nor beside the note of the sibling', async () => {
    await open(foldCard(st().project, 'side'));
    await page.act(() => useSibling.setState({ fresh: ['s10', TOP] }));
    await wait(320);
    const strip = page.find((p) => p.className === 'page-strip')[0], note = page.find((p) => p.className === 'sibling-note')[0];
    expect(textIn(strip)).toContain('Front');
    expect(textIn(note)).toContain(`${st().project.layers.find((l) => l.id === TOP)!.name.toLowerCase()}`);
    page.zero();
    await drag();
    expect(drawn()).toEqual([]);
  });
});

describe('what they show draws them', () => {
  it('the desk: another scrap, another light', async () => {
    const was = painted.n;
    await page.act(() => st().removeLayers(['s75']));
    await wait(40); // (one picture after the card)
    expect(drawn()).toEqual(['DeskLayer']);
    expect(painted.n).toBeGreaterThan(was);
    page.zero();
    await page.act(() => st().updateProject((d) => void (d.lighting.azimuthDeg += 40)));
    expect(drawn()).toEqual(['DeskLayer']);
  });

  it('the version line: a card with an older look, and back', async () => {
    looked.older = true;
    await page.act(() => st().updateLayer(TOP, (l) => void (l.transform.x += 2)));
    await wait(320);
    expect(page.find((p) => p.className === 'pk-older')).toHaveLength(1);
    looked.older = false;
    await page.act(() => st().updateLayer(TOP, (l) => void (l.transform.x += 2)));
    await wait(320);
    expect(page.find((p) => p.className === 'pk-older')).toHaveLength(0);
  });

  it('the pages: the card opened, another colour, another page', async () => {
    await open(foldCard(st().project, 'side'));
    expect(page.drawn.get('PageStrip')).toBe(1);
    for (const change of [(d: Project) => void (d.background.color = '#336699'), (d: Project) => void (d.pieceDefaults = { skill: 0.9 })]) {
      page.zero();
      await page.act(() => st().updateProject((d) => change(d as Project)));
      expect(page.drawn.get('PageStrip')).toBe(1);
    }
    await open(foldCard(crowdedCard(), 'top'));
    await open(crowdedCard());
    expect(page.find((p) => p.className === 'page-strip')).toHaveLength(0);
  });

  it('the pages: a piece that moved gives a new small picture, once the card rests', async () => {
    const before = pictures.made;
    await open(foldCard(st().project, 'side'));
    await untilMade(4);
    page.zero();
    await page.act(() => st().updateLayer(TOP, (l) => void (l.transform.x += 30)));
    expect(page.drawn.get('PageStrip')).toBeUndefined();
    await untilMade(1);
    await wait(300);
    expect(page.drawn.get('PageStrip')).toBe(1);
    expect(pictures.made).toBe(before + 5); // (and of no other page)
  });

  it('the note: another name, a piece that has gone', async () => {
    await page.act(() => useSibling.setState({ fresh: ['s10', TOP] }));
    await page.act(() => st().updateLayer(TOP, (l) => void (l.name = 'A Sun')));
    expect(textIn(page.find((p) => p.className === 'sibling-note')[0])).toContain('a sun');
    await page.act(() => st().removeLayers(['s10', TOP]));
    expect(page.find((p) => p.className === 'sibling-note')).toHaveLength(0);
  });
});

it('the scraps go with the view in the very step it moves', async () => {
  const el = deskCanvas(), at = () => `${String((el.style as Record<string, unknown>).transform)} ${String((el.style as Record<string, unknown>).left)}`;
  const seen = new Set([at()]);
  for (let i = 1; i <= 5; i++) {
    await page.act(() => st().setUi({ panX: st().ui.panX + 7, ...(i > 3 ? { zoom: st().ui.zoom * 1.1 } : {}) }));
    seen.add(at());
  }
  expect(seen.size).toBe(6);
});
