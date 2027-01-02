// The marks of hands on the card on screen (Engine.handsOn): planned once it has come to rest, each time from its pieces alone, never from the marks of before.
import { expect, it, vi } from 'vitest';
import { engine } from '../../engine/Engine';
import { markCard } from '../../harness/scenes/makingMarks';
import type { Project } from '../../model/types';
import type { RenderInput } from '../../render/contracts';
import type { HandMarks } from '../layers';

vi.mock('../../build/marks/tooth', () => import('./paperStandIn'));
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 0;

it('is planned anew after every change, and a card put back has the very same marks', async () => {
  const e = engine as unknown as { renderer: unknown; lastResult: unknown; handsFor: string; hands: HandMarks; requestRender: () => void };
  Object.assign(e, { renderer: {}, lastResult: {}, requestRender: () => {} });
  engine.builder.setWorkers(false);
  const home = markCard('tree', { skill: 0 });
  home.layers = home.layers.filter((l) => l.kind === 'shape');
  const shown = async (p: Project): Promise<RenderInput> => {
    for (const l of p.layers) await engine.builder.ensure(p, l);
    for (let i = 0; i < 100; i++) {
      const input = engine.renderInput(p, false, false, true);
      if (e.hands && e.hands.key === e.handsFor) return input;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('never planned');
  };
  const marks = (i: RenderInput): string[] => i.layers.filter((rl) => rl.rides !== undefined).map((rl) => `${rl.built!.version} ${rl.rides}`);
  const first = marks(await shown(home));
  expect(first.length).toBeGreaterThan(8);
  const there = await shown({ ...home, layers: home.layers.map((l, i) => (i === 4 ? { ...l, transform: { ...l.transform, x: l.transform.x + 90 } } : l)) });
  expect(marks(there)).not.toEqual(first);
  expect(there.layers.length - marks(there).length).toBe(home.layers.length);
  expect(marks(await shown(home))).toEqual(first);
}, 60000);
