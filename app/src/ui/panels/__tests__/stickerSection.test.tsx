/**
 * The Sticker section (GLU-128): level "more" (hidden at Simple, shown at All settings), a checkbox + Border width slider
 * (right = wider) + Backing chips, every edit one undo step, and the loader keeps the attribute.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear() },
    configurable: true,
    writable: true,
  });
});

vi.mock('../../../engine/Engine', () => ({
  effectiveElevationMm: () => 0.15,
  engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, setInteracting: () => {}, prefetchCapturePrograms: () => () => {} },
}));
vi.mock('../../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../../state/store')>();
  const real = m.useStore;
  const hook = ((sel?: (s: ReturnType<typeof real.getState>) => unknown) => (sel ? sel(real.getState()) : real.getState())) as typeof real;
  Object.assign(hook, real);
  return { ...m, useStore: hook };
});

import { useStore } from '../../../state/store';
import { LevelOverride } from '../../level/useInterfaceLevel';
import type { InterfaceLevel } from '../../level/levels';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { ShapeLayer } from '../../../model/types';
import { DEFAULT_STICKER } from '../../../model/sticker';
import { StickerSection, setSticker } from '../StickerSection';

const st = () => useStore.getState();
const unescape = (s: string) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const at = (level: InterfaceLevel, el: ReactElement) => unescape(renderToStaticMarkup(<LevelOverride level={level}>{el}</LevelOverride>));
const shape = (): ShapeLayer => st().project.layers.find((l) => l.kind === 'shape') as ShapeLayer;

beforeEach(() => {
  const p = createProject();
  p.layers.push(createShapeLayer(p, 'star'));
  st().setProject(p, { resetHistory: true });
});

describe('Sticker section', () => {
  it('is hidden at Simple and shows the checkbox at All settings, with no sliders until it is on', () => {
    expect(at('simple', <StickerSection layer={shape()} />)).not.toContain('Die-cut sticker');
    const all = at('all', <StickerSection layer={shape()} />);
    expect(all).toContain('Die-cut sticker');
    expect(all).toContain('data-level="more"');
    expect(all).not.toContain('Border width');
  });

  it('turning it on adds the default sticker (1.5 mm, white, gloss 0.8) in one undo step; Border width and Backing appear', () => {
    setSticker(shape().id, { ...DEFAULT_STICKER }, 'Make sticker');
    expect(shape().sticker).toEqual({ outlineMm: 1.5, backing: 'white', gloss: 0.8 });
    expect(st().past.at(-1)?.label).toBe('Make sticker');
    const all = at('all', <StickerSection layer={shape()} />);
    expect(all).toContain('Border width');
    expect(all).toMatch(/min="0"[^>]*max="5"|max="5"[^>]*min="0"/);
    expect(all).toContain('<span>None</span><span>Wide</span>'); // right = wider
    expect(all).toContain('1.5 mm');
    expect(all).toContain('Sticker backing');
    st().undo();
    expect(shape().sticker).toBeUndefined();
  });

  it('has a Glossy slider (0..1, right = glossier) that edits gloss in one undo step', () => {
    setSticker(shape().id, { ...DEFAULT_STICKER }, 'Make sticker');
    const all = at('all', <StickerSection layer={shape()} />);
    expect(all).toContain('Glossy');
    expect(all).toContain('<span>Matte</span><span>Glossy</span>');
    expect(all).toContain('80%');
    setSticker(shape().id, { ...shape().sticker!, gloss: 0.2 }, 'Sticker gloss');
    expect(shape().sticker?.gloss).toBe(0.2);
    st().undo();
    expect(shape().sticker?.gloss).toBe(0.8);
  });

  it('Add sticker adds a selected shape layer with the default sticker', async () => {
    const { addSticker } = await import('../../menus/actions');
    const id = addSticker();
    const l = st().project.layers.find((x) => x.id === id) as ShapeLayer;
    expect(l.kind).toBe('shape');
    expect(l.sticker).toEqual(DEFAULT_STICKER);
    expect(st().selection).toEqual([id]);
    expect(st().past.at(-1)?.label).toMatch(/^Add /);
  });

  it('removing it deletes the key (the layer is byte-identical to one without a sticker)', () => {
    const before = JSON.stringify(shape());
    setSticker(shape().id, { ...DEFAULT_STICKER }, 'Make sticker');
    setSticker(shape().id, undefined, 'Remove sticker');
    expect('sticker' in shape()).toBe(false);
    expect(JSON.stringify(shape())).toBe(before);
  });
});
