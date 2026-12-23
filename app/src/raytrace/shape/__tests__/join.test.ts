/** Pages, doors and what stands on a card are scenes of their own: joined into one, every material must still find its own pictures. */
import { describe, expect, it } from 'vitest';
import type { RtMaterial, RtMesh, RtScene, RtTexture } from '../../scene';
import { join } from '../standing';

const ground: RtMesh = { positions: new Float32Array(9), normals: new Float32Array(9), indices: new Uint32Array(3), material: 0 }, plain: RtMaterial = { color: [1, 1, 1], transmit: 0, thicknessMm: 0.3, roughness: 0.6, f0: 0.04, tooth: 0 };
/** A scene whose one material has a picture of its own for everything a material can have one for. */
function scene(first: number): RtScene {
  const textures = Array.from({ length: 4 }, (_, i): RtTexture => ({ width: 1, height: 1, data: Uint8Array.of(first + i, 0, 0, 255) }));
  const m: RtMaterial = { ...plain, texture: 0, skin: { texture: 1, relief: 'own' }, behind: { color: [1, 1, 1], texture: 2 }, creases: { texture: 3, core: [1, 1, 1] } };
  return { meshes: [ground, { ...ground, material: 1 }], materials: [plain, m], textures } as unknown as RtScene;
}
/** Every number in a material that is called `texture`, wherever it stands. */
const pictures = (v: unknown, at = ''): [string, number][] => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (k === 'texture' && typeof x === 'number' ? [[`${at}${k}`, x] as [string, number]] : pictures(x, `${at}${k}.`))) : []);

describe('scenes joined into one', () => {
  it('keep all their pictures: its own, its skin, the back, and where its fibres broke', () => {
    const parts = [scene(10), scene(20), scene(30)], out = join(parts[0], parts);
    expect(out.materials).toHaveLength(4);
    for (const [k, part] of parts.entries()) {
      const was = pictures(part.materials[1]), is = pictures(out.materials[k + 1]);
      expect(is.map(([name]) => name)).toEqual(was.map(([name]) => name));
      expect(is).toHaveLength(4);
      for (const [i, [name, n]] of is.entries()) expect(out.textures[n], `${k} ${name}`).toBe(part.textures[was[i][1]]);
    }
  });
});
