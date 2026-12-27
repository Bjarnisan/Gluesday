import { beforeEach, describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import type { GlueTypeId, ID, Project } from '../../model/types';
import { useStore } from '../store';
import { fixInPlace } from '../pieceDefaults';
import { costOfMarks, moveCost, WET_PULL_PX } from '../moveCost';

const st = () => useStore.getState();
const LATER = Date.now() + 3600_000; // (every glue has set)

function card(edit?: Project['editMode']): { a: ID; b: ID } {
  const p = startLoose(createProject({ styleId: 'cutglue' }));
  const a = createShapeLayer(p, 'star', '#e8b23a');
  const b = createShapeLayer(p, 'moon', '#f4d35e');
  p.layers.push(a, b);
  if (edit) p.editMode = edit;
  st().setProject(p);
  return { a: a.id, b: b.id };
}
const glueWith = (id: ID, type: GlueTypeId, skill?: number) =>
  st().updateLayer(id, (l) => {
    l.look = { ...l.look, glue: { ...l.look?.glue, type }, ...(skill === undefined ? {} : { cut: { ...l.look?.cut, skill } }) };
  });

/** What the sign says must be what the move does. */
function agrees(id: ID): ReturnType<typeof moveCost> {
  const said = moveCost(st().project, [id], LATER);
  const before = st().project.peels?.length ?? 0;
  st().updateLayer(id, (l) => void (l.transform.x += 40), { label: 'Move' });
  const added = (st().project.peels ?? []).slice(before);
  if (said) expect(costOfMarks(added)).toBe(said.cost);
  else expect(added).toEqual([]);
  st().undo();
  return said;
}

describe('what moving a stuck piece will cost', () => {
  beforeEach(() => st().setProject(createProject()));

  it('says nothing for a loose piece, a dry fit or a card that does not allow the move', () => {
    const { a } = card();
    expect(moveCost(st().project, [a], LATER)).toBeNull();
    for (const mode of ['dry-fit', 'keeps'] as const) {
      const ids = card(mode);
      fixInPlace([ids.a]);
      expect(moveCost(st().project, [ids.a], LATER)).toBeNull();
    }
  });

  it('is true to the marks the move then makes, glue by glue and hand by hand', () => {
    const said = new Set<string>();
    for (const glue of ['pva', 'glue-stick', 'hot-glue', 'spray', 'tape-corners', 'foam-pads', 'rubber-cement'] as const) {
      for (const skill of [0, 0.5, 0.75, 1]) {
        const { a } = card('stuck');
        fixInPlace([a]);
        glueWith(a, glue, skill);
        said.add(agrees(a)!.cost);
      }
    }
    expect([...said].sort()).toEqual(['clean', 'mark', 'tear']);
  });

  it('asks a firmer pull of a stronger glue, and hardly any of a wet one', () => {
    const { a, b } = card('stuck');
    fixInPlace([a, b]);
    glueWith(a, 'rubber-cement');
    glueWith(b, 'pva');
    expect(moveCost(st().project, [a], LATER)!.pullPx).toBe(4);
    expect(moveCost(st().project, [a, b], LATER)!.pullPx).toBe(10);
    expect(moveCost(st().project, [b], Date.now())!.pullPx).toBe(WET_PULL_PX);
  });
});
