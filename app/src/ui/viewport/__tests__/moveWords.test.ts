import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer, startLoose } from '../../../model/factory';
import { fixInPlace } from '../../../state/pieceDefaults';
import { useStore } from '../../../state/store';
import { nudgeSelection } from '../../panels/layerOps';
import { AGAIN_MS, disarm, forgetTearNote, TEAR_NOTE, useMoveSign } from '../moveWords';

const st = () => useStore.getState();
const x = () => st().project.layers[0].transform.x;
const sign = () => useMoveSign.getState().sign;
const toasts = vi.hoisted((): string[] => []);
vi.mock('../../project/overlays', () => ({ toast: (text: string) => (toasts.push(text), () => {}), confirmBox: async () => false }));
const notes = () => toasts.filter((t) => t === TEAR_NOTE).length;

function card(edit: 'stuck' | 'dry-fit'): void {
  const p = startLoose(createProject({ styleId: 'cutglue' }));
  const a = createShapeLayer(p, 'star', '#e8b23a');
  p.layers.push(a);
  p.editMode = edit;
  st().setProject(p);
  fixInPlace([a.id]);
  st().updateLayer(a.id, (l) => void (l.look = { ...l.look, glue: { ...l.look?.glue, type: 'pva' } }));
  st().select([a.id]);
}

describe('the arrow keys and a stuck piece', () => {
  beforeEach(() => {
    disarm();
    forgetTearNote();
    toasts.length = 0;
  });

  it('the first press only says what it costs, the second moves it, one undo step, and the first tear is explained once', () => {
    card('stuck');
    const from = x(), steps = st().past.length;
    nudgeSelection(5, 0);
    expect(x()).toBe(from);
    expect(st().past.length).toBe(steps);
    expect(sign()).toMatchObject({ cost: 'tear', again: true });
    nudgeSelection(5, 0, true); // (the key held down is not a second press)
    expect(x()).toBe(from);
    nudgeSelection(5, 0);
    nudgeSelection(5, 0, true);
    expect(x()).toBe(from + 10);
    expect(st().past.length).toBe(steps + 1);
    expect(st().ui.status).toBe('The card tore where it lay. Undo puts it back.');
    expect(notes()).toBe(1);

    st().undo();
    expect(x()).toBe(from);
    expect(st().project.peels).toBeUndefined();
    nudgeSelection(5, 0); // (undone: it asks again)
    expect(x()).toBe(from);
    toasts.length = 0;
    nudgeSelection(5, 0);
    expect(x()).toBe(from + 5);
    expect(notes()).toBe(0);
  });

  it('a dry fit moves at the first press, with no sign and nothing said', () => {
    card('dry-fit');
    const from = x(), status = st().ui.status;
    nudgeSelection(5, 0);
    expect(x()).toBe(from + 5);
    expect(sign()).toBeNull();
    expect(st().ui.status).toBe(status);
    expect(AGAIN_MS).toBe(1500);
  });
});
