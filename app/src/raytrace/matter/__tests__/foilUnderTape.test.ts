/** Foil under clear tape mirrors the room as bare foil does: the ray leaves from the top of the tape. Only on a card made since (mirroredAs 2). */
import { expect, it } from 'vitest';
import { packProject, unpackProject } from '../../../project/zip';
import { olderLook } from '../../../project/newestLook';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import { BODY_STEP } from '../body';

it('the shader lifts the ray out of the tape for the new mark alone', () => {
  const at = BODY_STEP.indexOf('m.extra.z < -1.5');
  expect(at).toBeGreaterThan(0);
  expect(BODY_STEP.slice(at, at + 200)).toMatch(/over\.film.*up = over\.p/);
});

it('a card keeps the look it was saved with, and is told of the new one', () => {
  const p = createProject();
  expect(p.mirroredAs).toBe(3);
  const foil = createShapeLayer(p, 'rect');
  foil.look = { ...foil.look, paper: { ...foil.look?.paper, type: 'foil' } } as typeof foil.look;
  for (const was of [undefined, 1, 2, 3] as const) {
    const q = { ...p, layers: [foil, createTapeLayer(p, 40, 40)] };
    if (was) q.mirroredAs = was;
    else delete q.mirroredAs;
    expect(unpackProject(packProject(q, [])).project.mirroredAs).toBe(was);
    const said = olderLook(q).items.map((i) => i.text).join(' ');
    expect(/under clear tape/.test(said)).toBe(was === 1);
    expect(/mirrors the room round it/.test(said)).toBe(!was);
    expect(/beside foil are as light/.test(said)).toBe(was !== 3);
  }
  // (without tape only what became of the things beside it; without foil nothing)
  expect(olderLook({ ...p, mirroredAs: 1, layers: [foil] }).items.length).toBe(1);
  expect(olderLook({ ...p, mirroredAs: 2, layers: [] }).items).toEqual([]);
});
