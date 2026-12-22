/**
 * "Dry fit or gluing?" (owner, 20 Dec): the mode chip in the status bar, the hold chip of each Layers row and the note at the top
 * of the selected-piece panel all say the same thing, worked out from look.glue.type and the tool in hand.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const storage = vi.hoisted(() => {
  const data = new Map<string, string>();
  const fake = {
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true, writable: true });
  return { data };
});
vi.mock('../../ai/useAiStatus', () => ({ useAiStatus: () => ({ state: 'offline', health: null, checkedAt: 0, message: '' }) }));
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { useStore } from '../../../state/store';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import type { GlueTypeId, Project, ShapeLayer } from '../../../model/types';
import { cardMode, pieceHold } from '../holdState';
import { HoldNote } from '../HoldNote';
import { StatusBar } from '../../menus/StatusBar';

function shapeWith(p: Project, glue: GlueTypeId | null): ShapeLayer {
  const l = createShapeLayer(p, 'star');
  if (glue) l.look = { ...l.look, glue: { type: glue } };
  return l;
}

beforeEach(() => {
  storage.data.clear();
  useStore.getState().setProject(createProject(), { resetHistory: true });
  useStore.getState().setUi({ status: 'Ready', busy: null, tool: 'select' });
});

describe('pieceHold', () => {
  it('names loose, glued, taped and foam pieces', () => {
    const p = createProject();
    expect(pieceHold(p, shapeWith(p, 'none'))).toMatchObject({ kind: 'loose', text: 'Loose', short: 'Loose' });
    expect(pieceHold(p, shapeWith(p, 'pva'))).toMatchObject({ kind: 'glued', text: 'Glued: White school glue' });
    expect(pieceHold(p, shapeWith(p, 'tape-corners'))).toMatchObject({ kind: 'taped', text: 'Taped' });
    expect(pieceHold(p, shapeWith(p, 'foam-pads'))).toMatchObject({ kind: 'foam' });
    expect(pieceHold(p, createTapeLayer(p, 10, 10)).kind).toBe('tape-strip');
  });
  it('a piece with glue on it is not called glued while the card is in Dry fit', () => {
    const p = { ...createProject(), editMode: 'dry-fit' as const };
    expect(pieceHold(p, shapeWith(p, 'pva'))).toMatchObject({ kind: 'glued', short: 'Glue', text: 'Glue: White school glue' });
    expect(pieceHold({ ...p, editMode: 'stuck' }, shapeWith(p, 'pva')).short).toBe('Glued');
  });
  it('the tooltip says what moving does, by the mode of the card', () => {
    const p = createProject();
    expect(pieceHold(p, shapeWith(p, 'none')).tip).toMatch(/moves freely/);
    const tip = (editMode?: 'dry-fit' | 'stuck' | 'keeps') => pieceHold({ ...p, editMode }, shapeWith(p, 'pva')).tip;
    expect(tip()).toMatch(/leaves a mark/);
    expect(tip('stuck')).toMatch(/leaves a mark/);
    expect(tip('dry-fit')).toMatch(/leaves no mark/);
    expect(tip('keeps')).toMatch(/not allowed/);
  });
});

describe('cardMode', () => {
  it('an empty card is a dry fit', () => {
    const p = createProject();
    expect(cardMode(p, 'select', 'Glue stick')).toMatchObject({ id: 'dry-fit' });
  });
  it('all loose = Dry fit, all glued = Stuck down, a mix counts', () => {
    const p = createProject();
    p.layers = [shapeWith(p, 'none'), shapeWith(p, 'none')];
    expect(cardMode(p, 'select', 'x').id).toBe('dry-fit');
    p.layers = [shapeWith(p, 'pva'), shapeWith(p, 'pva')];
    expect(cardMode(p, 'select', 'x').id).toBe('stuck');
    p.layers = [shapeWith(p, 'pva'), shapeWith(p, 'none'), shapeWith(p, 'none')];
    expect(cardMode(p, 'select', 'x')).toMatchObject({ id: 'mixed', text: '1 of 3 pieces stuck' });
    expect(cardMode({ ...p, editMode: 'dry-fit' }, 'select', 'x')).toMatchObject({ id: 'dry-fit', text: 'Pieces move freely' });
  });
  it('a glue, glitter or tape tool in hand is Gluing, whatever the pieces are', () => {
    const p = createProject();
    p.layers = [shapeWith(p, 'none')];
    expect(cardMode(p, 'glue', 'Glue stick')).toMatchObject({ id: 'gluing', text: 'Gluing: Glue stick' });
    expect(cardMode(p, 'glitter', 'x').id).toBe('gluing');
    expect(cardMode(p, 'tape', 'x')).toMatchObject({ id: 'gluing', text: 'Taping' });
  });
});

describe('what the owner sees', () => {
  it('the status bar always carries the mode chip (an empty card is a dry fit; the live tool change is in tests/ui)', () => {
    const html = renderToStaticMarkup(<StatusBar />);
    expect(html).toMatch(/data-testid="mode-chip"/);
    expect(html).toContain('pk-mode-dry-fit');
    expect(html).toContain('Nothing stuck yet');
    expect(html).toContain('Moving a stuck piece:');
  });
  it('the piece panel note shows the picked piece state', () => {
    const p = createProject();
    const l = shapeWith(p, 'none');
    expect(renderToStaticMarkup(<HoldNote project={p} layers={[l]} />)).toContain('Loose');
    expect(renderToStaticMarkup(<HoldNote project={p} layers={[shapeWith(p, 'hot-glue'), l]} />)).toContain('1 loose, 1 held');
  });
});
