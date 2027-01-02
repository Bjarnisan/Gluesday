// The marks of hands (src/marks): a photo's programs are asked for before anyone knows whether this card has any, so the guess must cover them wherever they may be.
import { expect, it, vi } from 'vitest';
import { engine } from '../../../engine/Engine';
import { markCard, MARK_CARDS } from '../../../harness/scenes/makingMarks';
import { LIFE } from '../../shape/life';
import { SceneBuilder } from '../../../three/scene3d';
import { inkFilm } from '../../films';
import { needsOfCard } from '../needs';

vi.mock('../../../build/marks/tooth', () => import('../../../marks/__tests__/paperStandIn'));
(globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame ??= () => 0;

it.each(MARK_CARDS)('%s: dried glue and rubbed-off colour are films a photo can draw, and it was told so', async (which) => {
  engine.builder.setWorkers(false);
  for (const skill of [0, 0.5, 1]) {
    const p = markCard(which, { skill });
    p.layers = p.layers.filter((l) => l.kind === 'shape');
    for (const l of p.layers) await engine.builder.ensure(p, l);
    engine.renderInput(p);
    await new Promise((r) => setTimeout(r, 300));
    const inks = new SceneBuilder().build(engine.renderInput(p), { photo: LIFE }).inks;
    // (at Weekend crafter a card may well have none)
    if (skill !== 0.5) expect(inks.length > 0, `${skill}`).toBe(skill < 0.75);
    expect(needsOfCard(p).has('marks')).toBe(skill < 0.75);
    if (inks.length) expect(inks.filter((q) => inkFilm(q, true)).length).toBeGreaterThan(0);
  }
}, 120000);
