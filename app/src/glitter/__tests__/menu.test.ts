/**
 * The right-click menu of a glitter row of the Layers list: the card's piece menu (ContextMenu.pieceItems) with Rename on top,
 * Pour more, Blow and Remove glitter, and Group kept on screen (greyed) when fewer than two pieces are picked.
 */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { GlitterLayer, Project } from '../../model/types';
import { createGlitterLayer } from '../model';
import { pieceItems } from '../../ui/viewport/ContextMenu';

function withGlitter(poured: boolean): { project: Project; id: string } {
  const project = createProject();
  const g: GlitterLayer = { ...createGlitterLayer(project), id: 'g1', name: 'Glitter', depositId: poured ? 'dep1' : null };
  project.layers.push(g);
  return { project, id: g.id };
}

describe('glitter row menu', () => {
  it('lists the actions of the owner brief, in the card menu order, with Rename first', () => {
    const { project, id } = withGlitter(true);
    const items = pieceItems(project, [id], null, { rename: true });
    const ids = items.map((i) => i.id);
    expect(ids[0]).toBe('head');
    expect(ids[1]).toBe('rename');
    for (const want of ['pour-more', 'blow', 'remove-glitter', 'dup', 'group', 'lock', 'hide', 'del']) expect(ids).toContain(want);
    expect(ids.indexOf('remove-glitter')).toBeGreaterThan(ids.indexOf('blow'));
  });

  it('Group is greyed with its reason for one row, and the card (no rename) does not list it', () => {
    const { project, id } = withGlitter(true);
    const group = pieceItems(project, [id], null, { rename: true }).find((i) => i.id === 'group');
    expect(group?.disabled).toBe(true);
    expect(pieceItems(project, [id]).some((i) => i.id === 'group' || i.id === 'rename')).toBe(false);
  });

  it('Blow is greyed until something is poured; Remove glitter is always offered', () => {
    const empty = withGlitter(false);
    const items = pieceItems(empty.project, [empty.id], null, { rename: true });
    expect(items.find((i) => i.id === 'blow')?.disabled).toBe(true);
    expect(items.find((i) => i.id === 'remove-glitter')?.disabled).toBe(false);
  });
});
