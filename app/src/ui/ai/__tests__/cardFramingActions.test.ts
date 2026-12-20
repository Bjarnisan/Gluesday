/**
 * The card picture's place in the project (owner answer card-picture-move): a new picture starts centred and just covering, the
 * place survives save and reopen, an old file without it reads as the plain cover, odd numbers in a file are cleaned, undo is exact.
 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => (data.has(k) ? data.get(k)! : null), setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k), clear: () => data.clear(), key: () => null, length: 0 },
    configurable: true,
    writable: true,
  });
});

import { endCoalesce, useStore } from '../../../state/store';
import { createProject } from '../../../model/factory';
import { normalizeProject } from '../../../project/zip';
import { framingOf, moveFraming, writeFraming, zoomFraming } from '../../../model/cardFraming';
import { setCardBackground } from '../assetActions';
import { applyProjectStyle } from '../../../project/styleSwitch';

const st = () => useStore.getState();
const bg = () => st().project.background;

function open() {
  st().setProject(createProject({ styleId: 'cutglue' }), { resetHistory: true });
  endCoalesce();
}

describe('the framing in the project', () => {
  it('a new card has no framing fields at all (so every old file reads the same)', () => {
    open();
    expect('imageZoom' in bg() || 'imageOffset' in bg()).toBe(false);
    expect(framingOf(bg())).toEqual({ zoom: 1, ox: 0, oy: 0 });
  });

  it('a move and a zoom are saved in the project, one undo step each, and undo and redo are exact', () => {
    open();
    setCardBackground('a_pic');
    endCoalesce();
    const before = st().project;
    const past0 = st().past.length;
    const f = zoomFraming(framingOf(bg()), 2, [750, 525], 3000, 2000, 1500, 1050);
    st().updateProject((d) => writeFraming(d.background, f), { label: 'Zoom card picture', coalesce: 'pic-zoom' });
    const f2 = moveFraming(f, -60, 30, 3000, 2000, 1500, 1050);
    st().updateProject((d) => writeFraming(d.background, f2), { label: 'Zoom card picture', coalesce: 'pic-zoom' }); // same key: one step
    expect(st().past.length).toBe(past0 + 1);
    expect(bg().imageZoom).toBe(2);
    expect(bg().imageOffset).toEqual([f2.ox, f2.oy]);
    const after = st().project;
    st().undo();
    expect(st().project).toEqual(before);
    st().redo();
    expect(st().project).toEqual(after);
  });

  it('survives save and reopen exactly (the version seam reads the fields)', () => {
    open();
    setCardBackground('a_pic');
    st().updateProject((d) => writeFraming(d.background, { zoom: 2.5, ox: 0.4, oy: -0.3 }), { label: 'Move card picture' });
    const reopened = normalizeProject(JSON.parse(JSON.stringify(st().project)));
    expect(reopened.background.imageZoom).toBe(2.5);
    expect(reopened.background.imageOffset).toEqual([0.4, -0.3]);
    expect(framingOf(reopened.background)).toEqual({ zoom: 2.5, ox: 0.4, oy: -0.3 });
  });

  it('an old file without the fields opens as the plain cover; a file with wild numbers is cleaned', () => {
    const old = JSON.parse(JSON.stringify(createProject({ styleId: 'cutglue' })));
    const a = normalizeProject(old);
    expect('imageZoom' in a.background || 'imageOffset' in a.background).toBe(false);
    old.background.imageZoom = 40;
    old.background.imageOffset = [7, 'x'];
    const b = normalizeProject(old);
    expect(b.background.imageZoom).toBe(4);
    expect(b.background.imageOffset).toEqual([1, 0]);
    old.background.imageZoom = 'big';
    old.background.imageOffset = null;
    const c = normalizeProject(old);
    expect('imageZoom' in c.background || 'imageOffset' in c.background).toBe(false);
  });

  it('a different picture starts centred and just covering; taking the picture off clears the place; the same picture again keeps it', () => {
    open();
    setCardBackground('a_pic');
    st().updateProject((d) => writeFraming(d.background, { zoom: 3, ox: 1, oy: 0 }), { label: 'Move card picture' });
    setCardBackground('a_pic'); // chosen again: the same picture keeps its place
    expect(bg().imageZoom).toBe(3);
    setCardBackground('a_other');
    expect('imageZoom' in bg() || 'imageOffset' in bg()).toBe(false);
    st().updateProject((d) => writeFraming(d.background, { zoom: 2, ox: 0, oy: 0.5 }), { label: 'Move card picture' });
    setCardBackground(null);
    expect('imageZoom' in bg() || 'imageOffset' in bg()).toBe(false);
    expect(bg().imageAssetId).toBeNull();
  });

  it('changing the style keeps the picture and its place', () => {
    open();
    setCardBackground('a_pic');
    st().updateProject((d) => writeFraming(d.background, { zoom: 2, ox: -0.5, oy: 0 }), { label: 'Move card picture' });
    applyProjectStyle('victorian');
    expect(bg().imageAssetId).toBe('a_pic');
    expect(framingOf(bg())).toEqual({ zoom: 2, ox: -0.5, oy: 0 });
  });
});
