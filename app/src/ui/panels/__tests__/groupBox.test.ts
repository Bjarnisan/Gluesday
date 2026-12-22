/** Flip and Turn are asked for while a scaled piece still shows its old cut: the box is measured once the new one is there. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// the cut of each piece: half its width. `cut` = what is drawn now, `next` = what the builder is making
const sim = vi.hoisted(() => ({ cut: 50, next: 50, land: null as null | (() => void) }));

vi.mock('../../../engine/Engine', () => ({
  engine: {
    builder: {
      isUpToDate: () => sim.cut === sim.next,
      ensure: () => new Promise<void>((done) => {
        const before = sim.land;
        sim.land = () => { sim.cut = sim.next; before?.(); done(); };
      }),
    },
  },
}));
vi.mock('../../viewport/geometry', () => ({
  layerFrame: (_p: unknown, l: { transform: { x: number } }) => ({ corners: [[l.transform.x - sim.cut, 0], [l.transform.x + 10, 10]] }),
  cornersBox: (pts: number[][]) => ({ x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: 0, y1: 10 }),
}));
vi.mock('../../viewport/groupCanvas', () => ({ frameMemberIds: (_p: unknown, ids: string[]) => ids }));

import { useStore } from '../../../state/store';
import { createProject, createShapeLayer } from '../../../model/factory';
import { atPickedCentre } from '../groupBox';

const settle = () => new Promise((r) => setTimeout(r, 0));
const land = async () => { sim.land?.(); sim.land = null; await settle(); };

beforeEach(() => {
  Object.assign(sim, { cut: 50, next: 50, land: null });
  const p = createProject();
  const l = createShapeLayer(p, 'star');
  l.transform.x = 100;
  p.layers.push(l);
  useStore.getState().setProject(p);
  useStore.getState().select([l.id]);
});

describe('atPickedCentre', () => {
  it('answers at once when nothing is being cut', () => {
    const act = vi.fn();
    atPickedCentre(act);
    expect(act).toHaveBeenCalledWith([80, 5]);
  });

  it('waits for the new cut and measures that one; two clicks are two answers', async () => {
    sim.next = 30;
    const act = vi.fn();
    atPickedCentre(act);
    atPickedCentre(act);
    expect(act).not.toHaveBeenCalled();
    await land();
    expect(act.mock.calls).toEqual([[[90, 5]], [[90, 5]]]);
  });

  it('a click is dropped when something else is picked meanwhile', async () => {
    sim.next = 30;
    const act = vi.fn();
    atPickedCentre(act);
    useStore.getState().select([]);
    await land();
    expect(act).not.toHaveBeenCalled();
  });
});
