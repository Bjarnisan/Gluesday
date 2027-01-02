/** "Restore it?" is being asked: the drawing programs of that card are begun meanwhile, all at a start that makes them for the first time, else the few that no start makes: the renderer knows which (Engine.expectCard, NFR-199, NFR-207). */
import { expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { workingView } from '../workingView';
import { Engine } from '../Engine';

it('the card is told as it will be drawn, its table included, and only looked up where somebody listens', () => {
  const e = new Engine({ viewport: false }), told: Project[] = [], base = createProject(), p: Project = { ...base, finish: { ...base.finish, showSurface: true } }, card = vi.fn(() => p);
  const renderer: { expect?(q: Project): void } = {};
  const own = e as unknown as { renderer: unknown; renderOn: boolean };
  e.expectCard(card);
  own.renderer = renderer;
  e.expectCard(card);
  expect(card).not.toHaveBeenCalled();
  renderer.expect = (q) => void told.push(q);
  e.expectCard(card);
  own.renderOn = false;
  e.expectCard(card);
  expect(told).toEqual([p, workingView(p)]);
  own.renderer = null;
});
