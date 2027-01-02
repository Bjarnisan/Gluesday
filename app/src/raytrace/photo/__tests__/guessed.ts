/** For needsGuess.test.ts and needsGlue.test.ts: a small card, laid out as a photo lays it out, and the guess held against it. */
import { beforeAll, expect, vi } from 'vitest';
import { createProject } from '../../../model/factory';
import type { Layer, Project } from '../../../model/types';
import { SceneBuilder } from '../../../three/scene3d';
import { cutFilm } from '../../films';
import { fromScene3D } from '../../fromScene3d';
import { LIFE } from '../../shape/life';
import { needsOf, needsOfCard, type Need } from '../needs';

// (the grain of the paper under the pens is baked on a canvas, which node has none of)
vi.mock('../../../build/marks/tooth', () => ({ toothSampler: () => (x: number, y: number, o: { tooth: number }) => void (o.tooth = Math.sin(40 * x) * Math.cos(40 * y)) }));

// (vi.mock is hoisted above the imports of this module; the engine is imported later still)
let engine: typeof import('../../../engine/Engine').engine;
let adapt: (scene: unknown, input: unknown) => object;
/** Called once at the top of a test file. */
export const ready = (): void => beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  engine = (await import('../../../engine/Engine')).engine;
  engine.builder.setWorkers(false);
  // (the options a photo gives the adapter: tape kinds, yarn and the rest)
  const proto = (await import('../../RayRenderer')).RayRenderer.prototype as unknown as { adapt: typeof adapt };
  adapt = proto.adapt.bind(proto);
}, 120000);

/** The card is so wide and high: room for what is laid in its middle, which is 2 cm across. */
export const MM = 40;
export const px = (mm: number): number => (mm * 300) / 25.4;
const paint = cutFilm(new Uint8Array(64).fill(200), 4, 4)!;
export const card = (): Project => {
  const p = createProject({ styleId: 'cutglue' });
  // (whether hands left something on it is not known before its pieces are cut: needsHands.test.ts)
  delete p.markedAs;
  p.canvas = { widthPx: Math.round(px(MM)), heightPx: Math.round(px(MM)), dpi: 300, presetId: 'custom' };
  return p;
};
export const at = <L extends Layer>(l: L, id: string): L => Object.assign(l, { id, name: id, seed: 7, transform: { ...l.transform, x: px(MM / 2), y: px(MM / 2), rotation: 0, scale: 1, flipX: false } });

async function both(p: Project): Promise<{ need: Need[]; guess: Need[] }> {
  for (const l of p.layers) await engine.builder.ensure(p, l);
  const input = engine.renderInput(p), sc = new SceneBuilder().build(input, { photo: LIFE });
  const rt = fromScene3D(sc, { ...(adapt(sc, input) as { seed: number }), quality: 'photo', ground: { color: [0.3, 0.3, 0.3] }, view: { x: 0, y: 0, width: MM, height: MM }, films: new Map(sc.sheets.filter((q) => q.material.decal).map((q) => [q.id, paint])) });
  return { need: [...needsOf(rt.materials)].sort(), guess: [...needsOfCard(p)].sort() };
}
/** Lacks nothing; has besides only `more`. */
export async function agrees(p: Project, more: Need[] = []): Promise<void> {
  const { need, guess } = await both(p);
  expect(need.filter((n) => !guess.includes(n)), 'the guess lacks').toEqual([]);
  expect(guess.filter((n) => !need.includes(n)), 'the guess has besides').toEqual(more);
}

