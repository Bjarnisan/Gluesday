// The "Tape holds that piece" note leaves the moment it stops being true, however the tape went.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const shown: { text: string; open: boolean; act?: () => void }[] = [];
vi.mock('../../project/overlays', () => ({
  confirmBox: vi.fn(),
  toast: (text: string, _tone: string, _ms: number, action?: { onClick: () => void }) => {
    const n = { text, open: true, act: action?.onClick };
    shown.push(n);
    return () => void (n.open = false);
  },
}));

import { watchTugs } from '../ModeSwitch';
import { useStore } from '../../../state/store';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import { deleteSelection } from '../../panels/layerOps';
import { liftTape } from '../../panels/holdActions';

const st = () => useStore.getState();
let stop = () => {};
let piece = '', tape = '';

beforeEach(() => {
  shown.length = 0;
  const p = createProject({ styleId: 'cutglue' });
  const k = p.canvas.dpi / 25.4;
  p.editMode = 'stuck';
  const a = createShapeLayer(p, 'rect', '#e8b23a');
  Object.assign(a, { width: 40 * k, height: 40 * k });
  a.transform = { ...a.transform, x: 60 * k, y: 80 * k, rotation: 0, scale: 1 };
  p.layers = [a];
  st().setProject(p);
  const t = createTapeLayer(p, 80 * k, 60 * k, 0);
  Object.assign(t, { lengthMm: 30, widthMm: 15 });
  st().addLayer(t);
  piece = a.id;
  tape = t.id;
  stop = watchTugs();
  drag();
});
afterEach(() => stop());

const drag = () => st().updateProject((d) => void (d.layers.find((l) => l.id === piece)!.transform.x += 100), { label: 'Move', coalesce: 'm' });
const open = () => shown.filter((n) => n.open).length;

describe('the tug note', () => {
  it('is said once for a whole drag', () => {
    drag();
    drag();
    expect(shown).toHaveLength(1);
    expect(open()).toBe(1);
  });
  it('leaves with the tape: its own button', () => {
    shown[0].act!();
    expect(open()).toBe(0);
    expect(st().project.layers).toHaveLength(1);
  });
  it('leaves with the tape: the panel and menu button', () => {
    liftTape([piece]);
    expect(open()).toBe(0);
  });
  it('leaves with the tape: the Delete key', () => {
    st().select([tape]);
    deleteSelection();
    expect(open()).toBe(0);
    expect(st().ui.status).not.toContain('Tape holds');
  });
  it('leaves with the tape: undo', () => {
    st().undo();
    expect(open()).toBe(0);
    expect(st().ui.status).not.toContain('Tape holds');
  });
  it('leaves when the strip is moved away, hidden, or the piece is deleted', () => {
    st().updateProject((d) => void (d.layers.find((l) => l.id === tape)!.transform.x += 900), { label: 'Move' });
    expect(open()).toBe(0);
    st().undo();
    drag();
    expect(open()).toBe(1);
    st().updateLayer(tape, (l) => void (l.visible = false));
    expect(open()).toBe(0);
    st().undo();
    drag();
    st().select([piece]);
    deleteSelection();
    expect(open()).toBe(0);
  });
  it('comes back on the next try after undo, without waiting', () => {
    liftTape([piece]);
    st().undo();
    drag();
    expect(open()).toBe(1);
  });
});
