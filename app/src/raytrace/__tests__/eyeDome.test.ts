/** Googly eyes in a photo: what lies under the clear dome is lit as a flat card, not as the steep foot of the dome. Only eyes made since (CraftLayer.bodyV 2). */
import { expect, it } from 'vitest';
import { buildSprite } from '../../craftbox/sprites';
import { craftSpec, createCraftLayer } from '../../craftbox/model';
import { createProject } from '../../model/factory';
import { olderLook, toNewestLook } from '../../project/newestLook';
import { packProject, unpackProject } from '../../project/zip';
import { craftSolids, type CraftSite } from '../../three/scene3d/craft';
import type { CraftLayer } from '../../model/types';

const PPM = 6, skinOf = (layer: CraftLayer) => {
  const project = createProject(), mm = project.canvas.dpi / 25.4;
  const site: CraftSite = { layer, sprite: buildSprite({ ...craftSpec(project, layer, PPM / mm), skill: 1 }, PPM, 1), spriteVersion: 'v', at: [1 / PPM, 0, 0, -1 / PPM, 0, 0], ground: () => 0.3, version: 'g', skill: 1, pxPerMm: mm };
  return craftSolids(site).find((s) => s.skin?.part === 'body')!.skin!;
};

it('says so of new eyes alone, and a saved pair keeps its look until it is brought up to date', () => {
  const p = createProject(), eyes = createCraftLayer('eyes', 100, 100, { sizeMm: 16, seed: 5 });
  p.layers = [eyes];
  expect(eyes.bodyV).toBe(2);
  expect(skinOf(eyes).clear).toBe(true);
  for (const bodyV of [undefined, 1] as const) expect(skinOf({ ...eyes, bodyV }).clear).toBeUndefined();
  expect(createCraftLayer('pompom', 0, 0, {}).bodyV).toBe(1);
  const ofEyes = (q: typeof p): string => olderLook(q).items.filter((i) => /^eye/.test(i.id)).map((i) => i.text).join();
  expect(ofEyes(p)).toBe('');
  for (const [bodyV, says] of [[1, /clear domes/], [undefined, /lies on what is under it/]] as const) {
    const { bodyV: _, ...rest } = eyes, old = { ...p, layers: [{ ...rest, ...(bodyV ? { bodyV } : {}) }] };
    expect(unpackProject(packProject(old, [])).project.layers).toEqual(old.layers);
    expect(ofEyes(old)).toMatch(says);
    expect((toNewestLook(old).layers[0] as CraftLayer).bodyV).toBe(2);
  }
});
