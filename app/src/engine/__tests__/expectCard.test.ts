/** "Restore it?" is being asked: the drawing programs of that card are begun meanwhile, where this start makes them for the first time (Engine.expectCard, NFR-199). */
import { expect, it, vi } from 'vitest';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { workingView } from '../workingView';
import { Engine } from '../Engine';

it('the card is told as it will be drawn, its table included, and only looked up where it is of use', () => {
  const e = new Engine({ viewport: false }), told: Project[] = [], base = createProject(), p: Project = { ...base, finish: { ...base.finish, showSurface: true } }, card = vi.fn(() => p);
  const renderer = { makesPrograms: () => false, expect: (q: Project) => void told.push(q) };
  const own = e as unknown as { renderer: unknown; renderOn: boolean };
  e.expectCard(card);
  own.renderer = renderer;
  e.expectCard(card);
  expect(card).not.toHaveBeenCalled();
  renderer.makesPrograms = () => true;
  e.expectCard(card);
  own.renderOn = false;
  e.expectCard(card);
  expect(told).toEqual([p, workingView(p)]);
  own.renderer = null;
});
