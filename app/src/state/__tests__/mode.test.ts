import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../model/factory';
import { useStore } from '../store';
import { fixInPlace } from '../pieceDefaults';
import { getNewCardMode, onTug, setNewCardMode, tugs } from '../mode';
import { cardMode } from '../../ui/panels/holdState';
import { requestEditMode, setEditMode } from '../../ui/menus/ModeSwitch';

const answer = vi.hoisted(() => ({ v: true }));
let asked = 0;
vi.mock('../../ui/project/overlays', () => ({ confirmBox: async () => (asked++, answer.v) }));

const st = () => useStore.getState();

function card() {
  const p = startLoose(createProject({ styleId: 'cutglue' }));
  const a = createShapeLayer(p, 'star', '#e8b23a');
  p.layers.push(a);
  st().setProject(p);
  fixInPlace([a.id]);
  return a.id;
}
const nudge = (id: string) => st().updateLayer(id, (l) => { l.transform.x += 40; }, { label: 'Move' });
const x = (id: string) => st().project.layers.find((l) => l.id === id)!.transform.x;

describe('editing modes (DOC-079..092)', () => {
  beforeEach(() => st().setProject(createProject()));

  it('no mode stored = derived as before (Dry fit with nothing stuck, Stuck down once glued)', () => {
    const a = card();
    expect(st().project.editMode).toBeUndefined();
    expect(cardMode(st().project, 'select', 'g').id).toBe('stuck');
    nudge(a);
    expect(st().project.peels!.length).toBeGreaterThan(0);
  });

  it('Dry fit: a glued piece moves and leaves no marks', () => {
    const a = card();
    setEditMode('dry-fit');
    nudge(a);
    expect(st().project.peels).toBeUndefined();
    expect(cardMode(st().project, 'select', 'g')).toMatchObject({ id: 'dry-fit', text: 'Pieces move freely' });
  });

  it('Stuck down: moves leave marks', () => {
    const a = card();
    setEditMode('stuck');
    nudge(a);
    expect(st().project.peels!.length).toBeGreaterThan(0);
  });

  it('For keeps: the move is refused with the tug warning; switching is one undo step', () => {
    const a = card();
    const before = x(a);
    const steps = st().past.length;
    setEditMode('keeps');
    expect(st().past.length).toBe(steps + 1);
    expect(st().past[st().past.length - 1].label).toBe('Moving a stuck piece is not allowed');
    let heard = 0;
    const off = onTug(() => heard++);
    const n = tugs();
    nudge(a);
    off();
    expect(x(a)).toBe(before);
    expect(st().project.peels).toBeUndefined();
    expect(heard).toBe(1);
    expect(tugs()).toBe(n + 1);
    expect(st().past.length).toBe(steps + 1); // the refused move added no undo step
    st().undo(); // the mode switch
    expect(st().project.editMode).toBeUndefined();
  });

  it('leaving Dry fit asks first; "start from here" glues the pieces down, "keep dry fitting" changes nothing', async () => {
    const p = startLoose(createProject({ styleId: 'cutglue' }));
    const a = createShapeLayer(p, 'star', '#e8b23a');
    p.layers.push(a);
    st().setProject(p);
    answer.v = false;
    expect(await requestEditMode('stuck')).toBe(false);
    expect(asked).toBe(1);
    expect(st().project.editMode).toBeUndefined();
    answer.v = true;
    expect(await requestEditMode('stuck')).toBe(true);
    expect(st().project.editMode).toBe('stuck');
    expect(cardMode(st().project, 'select', 'g').id).toBe('stuck');
    expect(await requestEditMode('keeps')).toBe(true); // nothing loose now: no question
    expect(asked).toBe(2);
  });

  it('"New cards start in" defaults to Dry fit and is remembered', () => {
    expect(getNewCardMode()).toBe('dry-fit');
    setNewCardMode('keeps');
    expect(getNewCardMode()).toBe('keeps');
    setNewCardMode('dry-fit');
  });

  it('For keeps leaves a loose piece free to move', () => {
    const p = startLoose(createProject({ styleId: 'cutglue' }));
    const a = createShapeLayer(p, 'star', '#e8b23a');
    p.layers.push(a);
    st().setProject(p);
    setEditMode('keeps');
    const before = x(a.id);
    nudge(a.id);
    expect(x(a.id)).toBe(before + 40);
  });
});
