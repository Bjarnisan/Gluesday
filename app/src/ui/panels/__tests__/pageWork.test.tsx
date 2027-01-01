/**
 * How much of the page is drawn anew for one thing done on a crowded card (crowdedCard.ts, 150 pieces). The list of pieces and the panel
 * under it are mounted for real, on a stand-in for the DOM, and React's own tree is asked after every commit which components were drawn.
 * These are counts, not times: they are the same on every computer.
 *
 * What must hold: a row is drawn only when something in it looks different (never in a drag), and a change of the card asks the list ONE
 * question, however many pieces there are. The whole program is counted in a browser by app/tests/perf/pagework.mjs.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../../model/types';

vi.mock('../../ai/sources', () => ({ useThumb: () => null })); // (thumbnails come from IndexedDB)

import { useStore } from '../../../state/store';
import { setGroupClosed } from '../../../state/groupUi';
import { setPieceDefault } from '../../../state/pieceDefaults';
import { beginDrag, endDrag } from '../../../project/history/coalesce';
import { mountCounted, textIn, type CountedPage } from './standInPage';
import { BESIDE, crowdedCard, PER_GROUP, TOP } from './crowdedCard';

const st = () => useStore.getState();
let page: CountedPage;
const zero = (): void => page.zero();
const act = (fn: () => unknown): Promise<void> => page.act(fn);
const count = (fn: () => void): Promise<void> => page.count(fn);
const row = (id: string) => page.rows.filter((r) => r === id).length;

beforeAll(async () => {
  // (a clock that goes on only when the test says so)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  st().setProject(crowdedCard(), { savedName: 'Crowded' });
  page = await mountCounted(async () => {
    const { LayersPanel } = await import('../LayersPanel');
    const { PropertiesPanel } = await import('../PropertiesPanel');
    return (
      <>
        <LayersPanel />
        <PropertiesPanel />
      </>
    );
  });
}, 30_000);

afterAll(() => (vi.useRealTimers(), page.unmount()));

beforeEach(async () => {
  await act(() => {
    st().setProject(crowdedCard(), { savedName: 'Crowded' });
    st().select([TOP]);
    return vi.advanceTimersByTimeAsync(40);
  });
  page.resetAsked();
});

describe('a crowded card: what is drawn anew in the list and the panel', () => {
  it('has a row for every piece (and each asks for the resolution)', async () => {
    expect(st().project.layers).toHaveLength(150);
    await count(() => st().setProject({ ...crowdedCard(), id: 'p_other', canvas: { ...st().project.canvas, dpi: 301 } }));
    expect(new Set(page.rows).size).toBe(150);
  });

  it('of 150 rows only those in and near sight are drawn whole, the others as their name alone', async () => {
    await count(() => st().setProject({ ...crowdedCard(), id: 'p_whole', canvas: { ...st().project.canvas, dpi: 302 } }));
    expect(page.drawn.get('WholeLayerRow')! + (page.drawn.get('WholeGroupRow') ?? 0)).toBeLessThanOrEqual(24);
    expect(page.drawn.get('FarRow')).toBeGreaterThan(120);
    // (every name is on the page all the same: it can be searched for)
    const names = page.find((p) => p.className === 'lp-far').map(textIn);
    for (const l of st().project.layers.slice(0, 100)) expect(names).toContain(l.name);
  });

  it('a pick far down: its row and those about it are whole, so that the list can roll there', async () => {
    await count(() => st().select(['s20']));
    const whole = page.find((p) => typeof p.className === 'string' && p.className.startsWith('lp-row') && !!p['data-node-id']).map((n) => page.propsOf(n)['data-node-id']);
    for (const id of ['s18', 's19', 's20', 's21', 's22']) expect(whole).toContain(id);
    expect(whole.length).toBeLessThanOrEqual(34);
  });

  it('a pick: the two rows that look different, once each', async () => {
    await count(() => st().select([BESIDE]));
    expect([...page.rows].sort()).toEqual([BESIDE, TOP]);
    expect(page.drawn.get('LayersPanel')).toBe(1);
    expect(page.drawn.get('PropertiesPanel')).toBe(1);
  });

  it('a drag of 60 steps: no row, and not the list', async () => {
    zero();
    const x = st().project.layers.at(-1)!.transform.x, held = beginDrag('move:test');
    for (let i = 1; i <= 60; i++) await act(() => st().updateProject((d) => void (d.layers.at(-1)!.transform.x = x + 3 * i), { label: 'Move', coalesce: 'move:test' }));
    endDrag(held);
    expect(st().project.layers.at(-1)!.transform.x).toBe(x + 180);
    expect(page.rows).toEqual([]);
    expect(page.drawn.get('LayersPanel')).toBeUndefined();
    // (of the panel only what shows the place, once a step: how it is cut, printed and glued stays)
    expect(page.drawn.get('TransformSection')).toBeGreaterThan(0);
    expect(page.drawn.get('TransformSection')).toBeLessThanOrEqual(60);
    for (const s of ['CutSection', 'PaperSection', 'GlueSection', 'HeightSection', 'ShapeProps']) expect(page.drawn.get(s), s).toBeUndefined();
    expect(st().past).toHaveLength(1);
  });

  it('a change of the card asks a handful of questions, not one per piece', async () => {
    await count(() => st().updateLayer(TOP, (l) => void (l.transform.x += 5)));
    expect(page.asked()).toBeGreaterThan(0);
    expect(page.asked()).toBeLessThanOrEqual(12);
  });

  it('undo and redo of a move: no row', async () => {
    await count(() => st().updateLayer(TOP, (l) => void (l.transform.x += 50)));
    await count(() => st().undo());
    expect(page.rows).toEqual([]);
    await count(() => st().redo());
    expect(page.rows).toEqual([]);
  });

  it('a slider in Cut: no row, not the list, and only the parts of the panel that show it', async () => {
    zero();
    for (let i = 0; i < 10; i++) await act(() => st().updateLayer(TOP, (l) => void (l.look.cut = { ...l.look.cut, roughness: i / 10 }), { coalesce: 'cut' }));
    expect(page.rows).toEqual([]);
    expect(page.drawn.get('LayersPanel')).toBeUndefined();
    expect(page.drawn.get('CutSection')).toBe(10);
    for (const s of ['PaperSection', 'GlueSection', 'HeightSection', 'ShapeProps', 'TransformSection', 'StickerSection', 'GrainSection', 'BehindSection']) expect(page.drawn.get(s), s).toBeUndefined();
  });

  it('the skill of the whole card: no row (they do not show it)', async () => {
    await count(() => setPieceDefault('skill', 0.8));
    expect(page.drawn.get('PropertiesPanel')).toBeGreaterThan(0);
    expect(page.rows).toEqual([]);
  });

  it('what a row does show draws that row: its glue, its name, its eye, its height', async () => {
    const edits: ((l: Layer) => void)[] = [(l) => void (l.look.glue = { type: 'foam-pads' }), (l) => void (l.name = 'Other'), (l) => void (l.visible = false), (l) => void (l.elevationMm = 3)];
    for (const edit of edits) {
      await count(() => st().updateLayer(TOP, (l) => edit(l as Layer)));
      expect(page.rows).toEqual([TOP]);
    }
  });

  it('a strip of tape taken off: its row goes, and the piece it held says so', async () => {
    const strip = st().project.layers.find((l) => l.kind === 'tape' && l.holds?.ids.some((id) => st().project.layers.some((x) => x.id === id && (x.kind === 'image' || x.kind === 'shape'))))!;
    const held = strip.kind === 'tape' ? strip.holds!.ids[0] : '';
    await count(() => st().removeLayers([strip.id]));
    expect(row(held)).toBe(1);
  });

  it('a group closed: its own row, and the list twice (at once, and when what left has gone)', async () => {
    zero();
    await act(async () => {
      setGroupClosed('g1', true);
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(page.rows).toEqual(['g1']);
    expect(page.drawn.get('LayersPanel')).toBeLessThanOrEqual(3);
    await count(() => setGroupClosed('g1', false));
    expect(page.rows).toHaveLength(1 + PER_GROUP);
  });
});
