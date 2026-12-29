/** Escape in the middle of a drag on the quick stage (quick/QuickStage.tsx): the thing goes back, the card is not changed. */
import { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endCoalesce, useStore } from '../../state/store';
import { partOf, setAskFirst, startCard } from '../actions';
import { QuickStage } from '../QuickStage';
import { useFakeDom } from './fakeDom';

const h = vi.hoisted(() => ({ hero: '' }));
vi.mock('../note', () => ({ ensureNote: () => Promise.resolve() })); // it draws, and there is no canvas here
vi.mock('../../engine/Engine', () => ({
  engine: {
    outlines: (id: string) => (id === h.hero ? [[[100, 100], [400, 100], [400, 400], [100, 400]]] : []),
    hitTest: () => h.hero,
    builder: { onBuilt: () => () => {} },
    whenShowable: () => Promise.resolve(),
    whenIdle: () => Promise.resolve(),
    setProject() {}, setView() {}, setInteracting() {}, requestRender() {},
  },
}));

const st = () => useStore.getState();
let dom: ReturnType<typeof useFakeDom>;
beforeEach(() => {
  setAskFirst(() => Promise.reject(new Error('asked')));
  startCard({ theme: 'birthday', skill: 'weekend', lang: 'en' });
  endCoalesce();
  h.hero = partOf(st().project, 'hero')!.ids[0];
  dom = useFakeDom();
});
afterEach(async () => {
  await dom.done();
  endCoalesce();
});

function Stage() {
  const [picked, setPicked] = useState<string | null>(null);
  const project = useStore((s) => s.project);
  return <QuickStage project={project} canvas={document.createElement('canvas')} first={null} describe="" picked={picked} onPick={setPicked} onTakeOff={() => {}} />;
}

describe('the quick stage', () => {
  it('Escape during a drag lets go of it: nothing moved, no undo step', async () => {
    await dom.mount(<Stage />);
    const card = () => dom.find((p) => p.className === ('q-card' as never))[0];
    const before = st().project, steps = st().past.length;
    await act(async () => void card().onPointerDown({ button: 0, clientX: 60, clientY: 60, pointerId: 1, stopPropagation() {} }));
    await act(async () => void card().onPointerMove({ clientX: 160, clientY: 120, pointerId: 1 }));
    const label = partOf(before, 'hero')!.label;
    const hero = dom.find((p) => typeof (p as Record<string, unknown>)['aria-label'] === 'string' && ((p as Record<string, unknown>)['aria-label'] as string).startsWith(label) && !!p.onKeyDown)[0];
    await act(async () => void hero.onKeyDown({ key: 'Escape', preventDefault() {} }));
    await act(async () => void card().onPointerUp());
    expect(st().project).toBe(before);
    expect(st().past.length).toBe(steps);
  });

  it('a drag that is let go of in the usual way moves the thing, as one step', async () => {
    await dom.mount(<Stage />);
    const card = () => dom.find((p) => p.className === ('q-card' as never))[0];
    const steps = st().past.length;
    await act(async () => void card().onPointerDown({ button: 0, clientX: 60, clientY: 60, pointerId: 1, stopPropagation() {} }));
    await act(async () => void card().onPointerMove({ clientX: 160, clientY: 120, pointerId: 1 }));
    await act(async () => void card().onPointerUp());
    expect(st().past.length).toBe(steps + 1);
  });
});
