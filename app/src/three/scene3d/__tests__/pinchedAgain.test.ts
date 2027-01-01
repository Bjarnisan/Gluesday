/**
 * A crease on the card that is moved, made harder or taken off (CUT-227) is drawn as if the card had been opened with it: the fine triangles
 * lie along the crease there is, not along the one before. They used to stay where they were made (3D paper at every level, a photo only
 * where the sheet lies dead flat: a God-like card that nobody handled), until something else about the card changed.
 */
import { beforeAll, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import type { Pinch } from '../../../model/pinches';
import type { Project } from '../../../model/types';
import { LIFE } from '../../../raytrace/shape/life';
import { SceneBuilder } from '..';
import { sameBits } from '../build';

let E: typeof import('../../../engine/Engine');
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
}, 90000);

const crease = (more: Partial<Pinch> = {}): Pinch => ({ kind: 'crease', x: 30, y: 50, x2: 210, y2: 125, much: 0.5, skill: 1, n: 9, ...more });

it.each([['3D paper', 1, 0], ['3D paper', 0.5, 0.35], ['photo', 1, 0], ['photo', 0.5, 0.35]] as const)('in %s at skill %s, handled %s', (view, skill, handling) => {
  // (half as wide and high as a card is: where the triangles are does not go by its size)
  const made = createProject({ dpi: 100 }), p: Project = { ...made, id: 'pinched', canvas: { ...made.canvas, widthPx: Math.round(made.canvas.widthPx / 2), heightPx: Math.round(made.canvas.heightPx / 2) }, pieceDefaults: { skill }, finish: { ...made.finish, handling } };
  const opts = view === 'photo' ? { photo: LIFE } : {}, B = new SceneBuilder(), seen = new Set<string>();
  for (const list of [[crease()], [crease({ y2: 250 })], [crease({ y2: 250, much: 0.9 })], [crease({ y2: 250 }), crease({ x: 150, y: 10, x2: 155, y2: 300, n: 4 })], null]) {
    const input = E.engine.renderInput({ ...p, ...(list ? { pinches: { v: 1, list } } : {}) }), now = B.build(input, opts).sheets[0], fresh = new SceneBuilder().build(input, opts).sheets[0];
    expect(now.mesh.index.length).toBe(fresh.mesh.index.length);
    expect(sameBits(now.mesh, fresh.mesh)).toBe(true);
    seen.add(now.meshVersion);
  }
  expect(seen.size).toBe(5);
}, 60000);
