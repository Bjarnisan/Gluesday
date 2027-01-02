/**
 * The properties stay when another piece is picked (PropertiesPanel.tsx useStay, who.ts, kit/anew.ts). What must hold, whatever was picked before:
 * the panel is the same as one made anew for that piece; no control in it writes to the piece before; a text typed or a knob held for the
 * piece before never gets to the piece that is shown now.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ID, Layer, Project } from '../../../model/types';

vi.mock('../../ai/sources', () => ({ useThumb: () => null }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => {} }));
vi.mock('../../../glitter/spots/make', () => ({ glitterBrightSpots: async () => {} }));
const sight = vi.hoisted(() => ({ all: 0 }));
vi.mock('../outOfSight', () => ({ allInSight: () => void sight.all++ }));

import { useStore } from '../../../state/store';
import { catchUpPanel } from '../panelPick';
import { editRuns } from '../../../project/history/coalesce';
import { useLevel } from '../../level/levelStore';
import { BESIDE, crowdedCard, TOP } from './crowdedCard';
import { markup, mountCounted, send as sendTo, type CountedPage, type PageNode } from './standInPage';

const st = () => useStore.getState();
let page: CountedPage;
let start: Project;

/** One of each kind, and pairs of a kind that look alike and that do not. */
const PIECES = { star: BESIDE, heart: TOP, custom: 's10', glued: 's25', image: 's1', image2: 's6', words: 's2', words2: 's3', tape: 's4', tape2: 's9', smear: 's5', smear2: 's20', button: 's7', eyes: 's22' } as const;
const layer = (id: ID): Layer => st().project.layers.find((l) => l.id === id)!;

/** The first line that differs (the whole of two panels says nothing to anybody). */
const firstDifference = (now: string, anew: string): { now?: string; anew?: string } | null => {
  const x = now.split('\n'), y = anew.split('\n'), i = x.findIndex((l, k) => l !== y[k]);
  return i < 0 && x.length === y.length ? null : { now: x[i]?.trim(), anew: y[i]?.trim() };
};

/** Picks, and waits for the panel. */
const pick = (...sel: ID[]) => page.act(() => {
  st().select(sel);
  catchUpPanel();
});
const panel = (): PageNode => page.find((p) => p.className === 'pp')[0];
const field = (name: string): PageNode => page.find((p, n) => n.nodeName === 'INPUT' && p['aria-label'] === name)[0];
const send = (n: PageNode, handler: string, more: object = {}): void => sendTo(page, n, handler, more);

beforeAll(async () => {
  start = crowdedCard();
  const set = (id: ID, look: Layer['look'], more: object = {}) => Object.assign(start.layers.find((l) => l.id === id)!, { look, ...more });
  start.pieceDefaults = { skill: 0.5, glueType: 'pva' };
  set(PIECES.custom, { cut: { skill: 0.9, tool: 'torn' }, paper: { type: 'kraft', wrinkle: 0.4 }, glue: { type: 'none' } }, { elevationMm: 4, grainAngle: 0.4 });
  set(PIECES.glued, { glue: { type: 'stitched' } }, { behind: true, sticker: { v: 1, outlineMm: 2, gloss: 0.5, backing: 'white' } });
  set(PIECES.image2, { paper: { type: 'glossy-photo', printMode: 'halftone' }, cut: { marginMm: 3 } }, { printBorderMm: 2 });
  set(PIECES.words2, { cut: { tool: 'knife' }, paper: { type: 'foil' } });
  st().setProject(start, { savedName: 'Crowded' });
  page = await mountCounted(async () => {
    const { PropertiesPanel } = await import('../PropertiesPanel');
    return <PropertiesPanel />;
  });
}, 30_000);
afterAll(() => page.unmount());
beforeEach(() => page.act(() => {
  useLevel.setState({ level: 'all' });
  st().setProject(start, { savedName: 'Crowded' });
}));
afterEach(() => editRuns.reset());

describe('the panel after another pick', () => {
  // (a sheet that is left out while a hand types is as tall as it was with the piece before: come back later it pushed the others about)
  it('has everything in sight again at once, and not at every change of the piece', async () => {
    await pick(PIECES.words);
    for (const id of [PIECES.words2, PIECES.image, PIECES.image2]) {
      sight.all = 0;
      await pick(id);
      expect(sight.all, id).toBe(1);
    }
    await page.act(() => {
      st().updateLayer(PIECES.image2, (l) => void (l.transform.scale *= 1.1));
      catchUpPanel();
    });
    expect(sight.all).toBe(1);
  });

  for (const level of ['all', 'simple'] as const)
    it(`is the panel made anew for that piece, whatever was there before (${level})`, async () => {
      // (at Simple one of each: the same parts, less of them shown)
      const ids = level === 'all' ? Object.values(PIECES) : [PIECES.star, PIECES.custom, PIECES.image2, PIECES.words, PIECES.tape, PIECES.smear, PIECES.button];
      await page.act(() => useLevel.setState({ level }));
      const anew = new Map<ID, string>();
      for (const id of ids) {
        await pick();
        await pick(id);
        anew.set(id, markup(panel()));
      }
      for (const a of ids)
        for (const b of ids) {
          if (a === b) continue;
          await pick(a);
          await pick(b);
          expect(firstDifference(markup(panel()), anew.get(b)!), `${layer(a).name}, then ${layer(b).name}`).toBeNull();
        }
    }, 60_000);

  it('and after several pieces, and back', async () => {
    await pick();
    await pick(TOP);
    const one = markup(panel());
    await pick(TOP, PIECES.custom);
    expect(markup(panel())).not.toBe(one);
    await pick(BESIDE);
    await pick(TOP);
    expect(markup(panel())).toBe(one);
  });

  it('no control in it writes to the piece before', async () => {
    let wrote = 0, used = 0;
    for (const [a, b] of [[TOP, BESIDE], [PIECES.custom, TOP], [TOP, PIECES.glued], [PIECES.image, PIECES.image2], [PIECES.image2, PIECES.image], [PIECES.words, PIECES.words2], [PIECES.image, TOP], [PIECES.words, PIECES.image], [PIECES.tape, PIECES.tape2], [PIECES.smear, PIECES.smear2], [PIECES.tape, TOP], [PIECES.button, PIECES.eyes]]) {
      await pick();
      await pick(a);
      await pick(b);
      const was = st(), before = layer(a);
      const controls = page.find((p, n) => !p.disabled && (typeof p.onClick === 'function' || typeof p.onChange === 'function' || n.nodeName === 'INPUT') && !/pp-sec-toggle|pp-jump|pp-hold|pp-follow-link|pp-ingroup/.test(String(p.className)));
      expect(controls.length, `${before.name}, then ${layer(b).name}`).toBeGreaterThan(5);
      used += controls.length;
      for (const n of controls) {
        const p = page.propsOf(n), kind = String(p.type ?? '');
        await page.act(() => {
          if (kind === 'range') {
            const lo = Number(p.min), hi = Number(p.max), v = Number(p.value);
            send(n, 'onChange', { target: { value: String(v > (lo + hi) / 2 ? lo + (hi - lo) * 0.2 : lo + (hi - lo) * 0.8) } });
          } else if (kind === 'checkbox') send(n, 'onChange', { target: { checked: !p.checked } });
          else if (n.nodeName === 'INPUT') {
            send(n, 'onFocus');
            send(n, 'onChange', { target: { value: '41' } });
          } else if (n.nodeName === 'TEXTAREA') send(n, 'onChange', { target: { value: 'Other words' } });
          else send(n, 'onClick');
        });
        if (n.nodeName === 'INPUT' && !['range', 'checkbox'].includes(kind)) await page.act(() => send(n, 'onBlur'));
        const now = st();
        expect(layer(a) === before, `${before.name}, then ${layer(b)?.name}: ${kind || n.nodeName} ${String(p['aria-label'] ?? p.title ?? '')}`).toBe(true);
        if (layer(b) !== was.project.layers.find((l) => l.id === b)) wrote++;
        if (now.project !== was.project || now.selection !== was.selection || now.ui !== was.ui) await page.act(() => useStore.setState({ project: was.project, selection: was.selection, ui: was.ui, past: was.past, future: was.future }));
      }
    }
    // (they did write: to the piece that is shown)
    expect(used).toBeGreaterThan(700);
    expect(wrote).toBeGreaterThan(350);
  }, 60_000);
});

describe('a text typed, and another piece picked before the field is left', () => {
  const type = async (name: string, text: string): Promise<PageNode> => {
    const n = field(name);
    await page.act(() => {
      send(n, 'onFocus');
      send(n, 'onChange', { target: { value: text } });
    });
    return n;
  };

  it('left while the piece it was typed for is still in sight: goes there, not to the other', async () => {
    await pick(TOP);
    const n = await type('X (mm)', '33'), other = layer(BESIDE), x = layer(TOP).transform.x;
    await page.act(async () => {
      st().select([BESIDE]); // (the press on the other piece)
      send(n, 'onBlur'); // (and with it the field is left: the panel follows a frame later)
      await new Promise((ok) => setTimeout(ok, 12));
    });
    expect(layer(TOP).transform.x).not.toBe(x);
    expect(layer(BESIDE)).toBe(other);
    expect(field('X (mm)').value).toBe(String(Number(((other.transform.x * 25.4) / st().project.canvas.dpi).toFixed(1))));
  });

  it('not left at all: goes nowhere, and the field of the other piece is a new one with its own number', async () => {
    await pick(TOP);
    const n = await type('X (mm)', '33'), project = st().project;
    await pick(BESIDE);
    expect(st().project).toBe(project);
    expect(field('X (mm)')).not.toBe(n);
    expect(field('X (mm)').value).not.toBe('33');
  });

  it('the words of a lettering: another box', async () => {
    await pick(PIECES.words);
    const box = page.find((_, n) => n.nodeName === 'TEXTAREA')[0];
    await pick(PIECES.words2);
    const now = page.find((_, n) => n.nodeName === 'TEXTAREA')[0];
    expect(now).not.toBe(box);
    expect(now.value).toBe((layer(PIECES.words2) as { text: string }).text);
  });
});

describe('a knob held while the pick changes', () => {
  it('lets go: another knob is under the hand, and the undo step is closed', async () => {
    await pick(TOP);
    const n = field('Skill');
    await page.act(() => {
      send(n, 'onPointerDown', { pointerId: 1 });
      send(n, 'onChange', { target: { value: '0.9' } });
    });
    expect(editRuns.dragging).toBe(true);
    await pick(BESIDE);
    expect(editRuns.dragging).toBe(false);
    expect(field('Skill')).not.toBe(n);
  });
});

describe('what is drawn', () => {
  it('for a piece cut, printed and glued alike: not those parts', async () => {
    await pick(TOP);
    await page.count(() => st().select([BESIDE]));
    expect(page.drawn.get('ShapeProps')).toBe(1); // (another shape)
    expect(page.drawn.get('TransformSection')).toBe(1);
    for (const s of ['CutSection', 'PaperSection', 'GlueSection', 'HeightSection', 'StickerSection', 'GrainSection', 'BehindSection']) expect(page.drawn.get(s), s).toBeUndefined();
  });
});
