/** Closed, Open and Standing while the card is still being folded up: it may change, or fail, before it is there. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../../../model/types';

interface Asked { front: Project; done: () => void; fail: (e: Error) => void }
const asked: Asked[] = [];
const setScenePose = vi.fn();
vi.mock('../../../../engine/Engine', () => ({
  engine: {
    renderInputs: (projects: Project[]) => new Promise((done, fail) => asked.push({ front: projects[0], done: () => done(projects.map((project) => ({ project, layers: [] }))), fail })),
    poseSoon: async () => undefined, // (made at the first picture then)
    setScenePose: (p: unknown) => setScenePose(p),
    setInteracting: () => undefined,
    requestRender: () => undefined,
  },
}));

const { createProject } = await import('../../../../model/factory');
const { useStore } = await import('../../../../state/store');
const { useRenderMode } = await import('../../../../state/renderMode');
const { leaveCardView, showCard, useCardView } = await import('../cardView');

const settle = async (): Promise<void> => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const status = (): string => useStore.getState().ui.status;
const pose = () => useCardView.getState().pose;
const card = (id: string, color: string): Project => {
  const p = createProject({ dpi: 100 });
  return { ...p, id, background: { ...p.background, color }, opening: { v: 1, fold: 'side', open: 'front', parked: {} } };
};

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  asked.length = 0;
  setScenePose.mockClear();
  useStore.setState({ project: card('one', '#ff0000') });
  useStore.getState().setUi({ status: 'Ready' });
});
afterEach(() => {
  leaveCardView();
  vi.unstubAllGlobals();
});

describe('looking at the folded card', () => {
  it('a card that changes while it is folded up is folded again, with what is on it now', async () => {
    const shown = showCard('open');
    useStore.setState({ project: card('one', '#00ff00') });
    asked[0].done();
    await settle();
    expect(asked.length).toBe(2);
    expect(asked[1].front.background.color).toBe('#00ff00');
    asked[1].done();
    await shown;
    expect(pose()).toBe('open');
    expect(status()).toBe('The card, open');
    expect(setScenePose).toHaveBeenCalledTimes(1);
    expect(useRenderMode.getState().orbit).not.toBeNull();
  });

  it('another card, or one that no longer folds, in the meantime: back to the flat page', async () => {
    for (const next of [card('two', '#ffffff'), { ...card('one', '#ffffff'), opening: undefined }]) {
      asked.length = 0;
      useStore.setState({ project: card('one', '#ff0000') });
      const shown = showCard('standing');
      useStore.setState({ project: next });
      asked[0].done();
      await shown;
      expect(pose()).toBeNull();
      expect(status()).not.toContain('Folding');
    }
  });

  it('when folding fails everything is as before, and the status line says so', async () => {
    const shown = showCard('open');
    asked[0].fail(new Error('out of memory'));
    await expect(shown).resolves.toBeUndefined();
    expect(pose()).toBeNull();
    expect(useRenderMode.getState().orbit).toBeNull();
    expect(status()).toBe('The card could not be folded up. Please try again.');
    // and it can be tried again
    const again = showCard('open');
    asked[1].done();
    await again;
    expect(status()).toBe('The card, open');
  });

  it('leaving while it is folded up takes the message away, and nothing comes after it', async () => {
    const shown = showCard('open');
    leaveCardView();
    expect(status()).not.toContain('Folding');
    asked[0].done();
    await shown;
    expect(pose()).toBeNull();
    expect(setScenePose).not.toHaveBeenCalledWith(expect.objectContaining({ apply: expect.anything() }));
  });

  it('another button in the meantime: that one counts', async () => {
    const first = showCard('open'), second = showCard('standing');
    asked[1].done();
    asked[0].done();
    await Promise.all([first, second]);
    expect(pose()).toBe('standing');
    expect(status()).toBe('The card, standing');
  });

  it('a change that cannot be folded while the card is looked at ends the view and says so', async () => {
    const shown = showCard('open');
    asked[0].done();
    await shown;
    useStore.setState({ project: card('one', '#0000ff') });
    expect(asked.length).toBe(2);
    asked[1].fail(new Error('out of memory'));
    await settle();
    expect(pose()).toBeNull();
    expect(status()).toBe('The card could not be folded up. Please try again.');
  });
});
