/** The ways a text is made (WrittenProps.tsx TEXT_WAYS, setWay): one row of choices, and what each of them begins with. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../../model/factory';
import { WRITTEN_BITE, WRITTEN_BLOCK, WRITTEN_EDGE, WRITTEN_FLOW } from '../../../model/newMarks';
import type { TextLayer } from '../../../model/types';
import { useStore } from '../../../state/store';
import { useLevel } from '../../level/levelStore';
import { catchUpPanel } from '../panelPick';
import { BIG_CAP_MM, MESSAGE_CAP_MM, TEXT_WAYS, wayOf } from '../WrittenProps';
import { mountCounted, send, textIn, type CountedPage, type PageNode } from './standInPage';

const st = () => useStore.getState(), layer = () => st().project.layers[0] as TextLayer;
let page: CountedPage;
const words = (): string => textIn(page.container);
const chip = (label: string): PageNode => page.find((p, n) => n.nodeName === 'BUTTON' && p.role === 'radio' && textIn(n).includes(label))[0];
const press = (label: string) => page.act(() => {
  send(page, chip(label), 'onClick');
  catchUpPanel();
});
const fresh = () => {
  const p = createProject(), l = createTextLayer(p, 'MERRY CHRISTMAS GRANDMOTHER AND GRANDFATHER') as TextLayer;
  Object.assign(l, { id: 't', palette: ['#bd0b2b', '#1f7a4d', '#1d4e89'], colorMode: 'alternate', sizeMm: 24 });
  delete l.wrap;
  return { ...p, layers: [l] };
};

beforeAll(async () => {
  st().setProject(fresh(), { savedName: 'Ways' });
  st().select(['t']);
  page = await mountCounted(async () => {
    const { PropertiesPanel } = await import('../PropertiesPanel');
    return <PropertiesPanel />;
  });
}, 30_000);
afterAll(() => page.unmount());
beforeEach(() => page.act(() => {
  useLevel.setState({ level: 'simple' });
  st().setProject(fresh(), { savedName: 'Ways' });
  st().select(['t']);
  catchUpPanel();
}));

describe('how a text is made', () => {
  it('three ways, all of them at Simple', () => {
    expect(TEXT_WAYS.map((w) => w.label)).toEqual(['Cut-out letters', 'Write a message', 'Draw big letters']);
    for (const w of TEXT_WAYS) expect(chip(w.label), w.label).toBeTruthy();
    expect(wayOf(layer())).toBe('cut');
  });

  it('big letters: crayon, 30 mm, the marks of today, the colours as they were', async () => {
    await press('Draw big letters');
    expect(layer().written).toMatchObject({ v: 1, tool: 'crayon', e: WRITTEN_EDGE, flow: WRITTEN_FLOW, bite: WRITTEN_BITE, block: WRITTEN_BLOCK });
    expect([layer().sizeMm, layer().colorMode, layer().palette.length]).toEqual([BIG_CAP_MM, 'alternate', 3]);
    expect(chip('Draw big letters')['aria-checked'] ?? page.propsOf(chip('Draw big letters'))['aria-checked']).toBe(true);
    expect(words()).toContain('Letter height');
    // (one step back, and it is cut out again)
    await page.act(() => { st().undo(); catchUpPanel(); });
    expect(wayOf(layer())).toBe('cut');
    expect(layer().sizeMm).toBe(24);
  });

  it('from one to the other: a message is small and of one colour, and no longer drawn', async () => {
    await press('Draw big letters');
    await press('Write a message');
    expect(layer().written).toMatchObject({ tool: 'felt' });
    expect(layer().written!.block).toBeUndefined();
    expect([layer().sizeMm, layer().colorMode]).toEqual([MESSAGE_CAP_MM, 'single']);
    await press('Draw big letters');
    expect(layer().sizeMm).toBe(BIG_CAP_MM);
    await press('Cut-out letters');
    expect(layer().written).toBeUndefined();
  });

  it('whose handwriting is asked for writing only', async () => {
    await page.act(() => useLevel.setState({ level: 'all' }));
    await press('Write a message');
    expect(words()).toContain('Joined up');
    await press('Draw big letters');
    expect(words()).not.toContain('Joined up');
  });
});
