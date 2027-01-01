/**
 * A number field shows its value rounded (19.05 mm reads 19.1). One that is visited and left, or typed in and typed back, writes nothing: no
 * value, no undo step, no mark where a piece was stuck. Every number field of the panels, however it is left; and a real change still counts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../ai/sources', () => ({ useThumb: () => null }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {} }));

import { engine } from '../../../engine/Engine';
import { captureFor, withCapture } from '../../../model/capture';
import type { ID, Project } from '../../../model/types';
import { useStore } from '../../../state/store';
import { saysTheSame } from '../../kit';
import { useLevel } from '../../level/levelStore';
import { catchUpPanel } from '../panelPick';
import { crowdedCard } from './crowdedCard';
import { mountCounted, send, textIn, type CountedPage, type PageNode } from './standInPage';

const st = () => useStore.getState();
let page: CountedPage;
let start: Project;
const PHOTO = 's1', WORDS = 's2', TAPE = 's4', SMEAR = 's5', BUTTON = 's7', SHAPE = 's148';

const text = (n: PageNode): boolean => n.nodeName === 'INPUT' && !['range', 'checkbox', 'color', 'file', 'radio'].includes(String(page.propsOf(n).type ?? 'text'));
const named = (name: string): PageNode => page.find((p, n) => text(n) && p['aria-label'] === name)[0];
/** The number fields that are seen, by name. */
const fields = (): string[] => page.find((_, n) => text(n)).map((n) => String(page.propsOf(n)['aria-label']));
/** The readouts beside a slider that can be typed into. */
const readouts = (): string[] => page.find((p) => p.className === 'pk-slider-value-btn').map((n) => String(page.propsOf(n)['aria-label']).replace(/ value,.*/, ''));

const say = (n: PageNode, value: string) => page.act(() => send(page, n, 'onChange', { target: { value } }));
const leave = (n: PageNode) => page.act(() => send(page, n, 'onBlur'));
const key = (n: PageNode, k: string) => page.act(() => send(page, n, 'onKeyDown', { key: k }));
/** The four ways out. (Enter and Escape leave the field by its own blur.) */
const WAYS: Record<string, (n: PageNode) => Promise<void>> = {
  Enter: (n) => key(n, 'Enter'),
  Escape: (n) => key(n, 'Escape'),
  Tab: async (n) => {
    await key(n, 'Tab');
    await leave(n);
  },
  'a click elsewhere': leave,
};
/** Goes into a field, or opens a readout. */
const enter = async (name: string, readout: boolean): Promise<PageNode> => {
  if (readout) await page.act(() => send(page, page.find((p) => p.className === 'pk-slider-value-btn' && String(p['aria-label']).startsWith(`${name} value,`))[0], 'onClick'));
  const n = readout ? named(`${name} exact value`) : named(name);
  n.blur = () => send(page, n, 'onBlur');
  n.select = () => {};
  await page.act(() => send(page, n, 'onFocus'));
  return n;
};
const show = (...sel: ID[]) => page.act(() => {
  st().select(sel);
  catchUpPanel();
});

/** Visits everything named, in every way, untouched and typed back: the card is the very same object after it. */
async function visitAll(names: string[], readout: boolean): Promise<void> {
  for (const name of names)
    for (const [way, out] of Object.entries(WAYS))
      for (const touched of [false, true]) {
        const before = st(), n = await enter(name, readout), was = String(page.propsOf(n).value);
        if (touched) {
          await say(n, `${was}7`);
          await say(n, was);
        }
        await out(n);
        const what = `${name}, ${touched ? 'typed back' : 'untouched'}, ${way}`;
        expect(st().project === before.project, what).toBe(true);
        expect(st().past === before.past, what).toBe(true);
      }
}

beforeAll(async () => {
  start = crowdedCard();
  start.editMode = 'stuck';
  start.pieceDefaults = { skill: 0.3, glueType: 'pva' };
  // (nothing here lies, measures or shines at a round number)
  for (const l of start.layers) {
    if (l.kind !== 'glitter') l.transform = { ...l.transform, x: l.transform.x + 0.37, y: l.transform.y + 0.41, ...(l.kind === 'glue' ? {} : { scale: l.transform.scale * 1.0137 }) };
    if (l.id === PHOTO && l.kind === 'image') Object.assign(l, { photoAdjust: { brightness: 12.4, contrast: -7.7 }, grainAngle: 0.4013 });
    if (l.id === SHAPE && l.kind === 'shape') Object.assign(l, { width: 451.3, height: 317.7, grainAngle: 0.2007 });
  }
  start.lighting = { ...start.lighting, azimuthDeg: start.lighting.azimuthDeg + 0.43, elevationDeg: start.lighting.elevationDeg - 0.38 };
  start.finish = withCapture(start.finish, captureFor('vhs', { vhs: { stamp: { show: true, date: '1998-12-24', time: '19:42' } } }));
  st().setProject(start, { savedName: 'Crowded' });
  useLevel.setState({ level: 'all' });
  const ring: [number, number][] = [[10, 10], [113.7, 10], [113.7, 91.3], [10, 91.3]];
  vi.spyOn(engine.builder, 'latest').mockReturnValue({ version: 'v', buildScale: 1, pieces: [{ x: 0, y: 0, width: 124, height: 102, pad: 10, rings: [ring] }] } as never);
  page = await mountCounted(async () => {
    const { PropertiesPanel } = await import('../PropertiesPanel');
    const { ScenePanel } = await import('../scene/ScenePanel');
    return (
      <>
        <PropertiesPanel />
        <ScenePanel />
      </>
    );
  });
}, 30_000);
afterAll(async () => {
  await page.unmount();
  vi.restoreAllMocks();
});
beforeEach(() => page.act(() => {
  useLevel.setState({ level: 'all' });
  st().setProject(start, { savedName: 'Crowded' });
  st().select([]);
  catchUpPanel();
}));

describe('a number field that says what it said', () => {
  for (const [what, id, has] of [
    ['a paper shape', SHAPE, ['W (mm)', 'H (mm)', 'Width (mm)', 'Height (mm)', 'X (mm)', 'Y (mm)']],
    ['a photo', PHOTO, ['Width (mm)', 'Height (mm)', 'X (mm)', 'Y (mm)']],
    ['lettering', WORDS, ['Width (mm)', 'Height (mm)', 'X (mm)', 'Y (mm)']],
    ['tape', TAPE, ['X (mm)', 'Y (mm)']],
    ['a glue smear', SMEAR, ['X (mm)', 'Y (mm)']],
    ['a button', BUTTON, ['X (mm)', 'Y (mm)']],
  ] as const)
    it(`${what}: writes nothing`, async () => {
      const scene = fields();
      await show(id);
      const mine = fields().slice(0, fields().length - scene.length);
      expect(mine).toEqual([...has]);
      await visitAll(mine, false);
      expect(st().project.peels).toBeUndefined();
    });

  it('the light and the date in the picture: writes nothing', async () => {
    const names = fields();
    expect(names).toEqual(expect.arrayContaining(['Light direction (degrees)', 'Light height (degrees)']));
    expect(names.filter((n) => n.startsWith('Date stamp')).length).toBe(2);
    // (the date is written as it is typed, and only when it is another one)
    await visitAll(names, false);
  });

  it('the readout beside a slider: writes nothing', async () => {
    for (const id of [PHOTO, SHAPE]) {
      await show(id);
      const all = readouts();
      expect(all).toContain('Grain angle');
      if (id === PHOTO) expect(all.length).toBeGreaterThan(4);
      await visitAll(all, true);
    }
  });

  it('nor after a step with an arrow: the step counts, exactly, and leaving adds nothing', async () => {
    await show(SHAPE);
    const x = st().project.layers.find((l) => l.id === SHAPE)!.transform.x, mm = st().project.canvas.dpi / 25.4;
    const n = await enter('X (mm)', false);
    await key(n, 'ArrowUp');
    await leave(n);
    expect(st().project.layers.find((l) => l.id === SHAPE)!.transform.x).toBeCloseTo(x + mm, 6);
    expect(st().past).toHaveLength(1);
  });

  it('nor when the card changed under it: what is new stays', async () => {
    await show(SHAPE);
    const n = await enter('X (mm)', false);
    await page.act(() => st().updateLayer(SHAPE, (l) => void (l.transform.x += 100)));
    const project = st().project;
    await leave(n);
    expect(st().project).toBe(project);
  });
});

describe('a number that was changed', () => {
  it('counts once, by Enter, Tab or a click elsewhere; not by Escape', async () => {
    for (const [way, out] of Object.entries(WAYS)) {
      await page.act(() => st().setProject(start, { savedName: 'Crowded' }));
      await show(SHAPE);
      const n = await enter('X (mm)', false);
      await say(n, '33');
      await out(n);
      const { x } = st().project.layers.find((l) => l.id === SHAPE)!.transform;
      expect((x * 25.4) / st().project.canvas.dpi, way).toBeCloseTo(way === 'Escape' ? (start.layers.find((l) => l.id === SHAPE)!.transform.x * 25.4) / start.canvas.dpi : 33, 6);
      expect(st().past, way).toHaveLength(way === 'Escape' ? 0 : 1);
    }
  });

  it('beside a slider too', async () => {
    await show(PHOTO);
    const [first] = readouts(), n = await enter(first, true);
    await say(n, '40');
    await key(n, 'Enter');
    expect(st().past).toHaveLength(1);
    const shown = page.find((p) => p.className === 'pk-slider-value-btn')[0];
    expect(textIn(shown)).toContain('40');
  });
});

it('what counts as the same', () => {
  for (const [a, b] of [['19.1', '19.1'], [' 19.1 ', '19.1'], ['19,1', '19.1'], ['19.10', '19.1'], ['+5', '5'], ['−5', '-5'], ['', '']]) expect(saysTheSame(a, b), `${a} for ${b}`).toBe(true);
  for (const [a, b] of [['19.05', '19.1'], ['19', '19.1'], ['', '0'], ['0', ''], ['19.1 mm', '19.1'], ['-5', '5']]) expect(saysTheSame(a, b), `${a} for ${b}`).toBe(false);
});
