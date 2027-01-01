/**
 * The torn edge of the card itself (final picture only): where its printed skin came away, bare paper shows. A piece has that painted into
 * the picture of its face (materials.ts faceTexture); a card has no such picture, only its colour or a photo that is laid over all of it,
 * so here the triangles of the band, fine as they are (tear.ts), get a material of their own.
 */
import { finish } from '../../util/steps';
import type { Sheet3D } from '../../three/scene3d';
import { tornBand } from '../materials';
import type { RtMaterial, RtMesh, V3 } from '../scene';
import { tearBand, unevenTear } from './tear';


export { tearBand };

const parts = new WeakMap<object, [RtMesh, RtMesh | null]>();

/** The face without the band, and the band. */
export const withoutBand = (...a: Parameters<typeof withoutBandSteps>): [RtMesh, RtMesh | null] => finish(withoutBandSteps(...a));
/** withoutBand() in small parts: a torn card has some hundred thousand triangles. */
export function* withoutBandSteps(s: Sheet3D, face: RtMesh, widthMm: number, heightMm: number): Generator<void, [RtMesh, RtMesh | null]> {
  const t = s.tear, uv = s.mesh.uv;
  if (!t) return [face, null];
  const had = parts.get(s.mesh);
  if (had) return had;
  const skin: number[] = [], bare: number[] = [], I = face.indices, uneven = unevenTear(s.material.seed);
  for (let k = 0; k < I.length; k += 3) {
    if (k % 9000 === 8997) yield;
    let u = 0, v = 0;
    for (let c = 0; c < 3; c++) { u += (uv[2 * I[k + c]] * widthMm) / 3; v -= (uv[2 * I[k + c] + 1] * heightMm) / 3; }
    const b = tearBand(t, u, v);
    // (how its end frays is asked for only where there is a band at all)
    (b.gap > 0.02 && b.back < 0.5 && b.front + uneven.frays(u, v, uneven.stands(u, v)) < 0 ? bare : skin).push(I[k], I[k + 1], I[k + 2]);
  }
  const made: [RtMesh, RtMesh | null] = [{ ...face, indices: Uint32Array.from(skin) }, bare.length ? { ...face, indices: Uint32Array.from(bare) } : null];
  parts.set(s.mesh, made);
  return made;
}

/**
 * Paper without its skin: no print, no coating, no foil. `back`: the other face of the sheet, which has none of these either. A sheet that
 * has one colour through and through is only paler there, where its fibres stand loose; of any other the core shows.
 */
export function barePaper(front: RtMaterial, back: RtMaterial, sheet: V3, core: V3, printed: boolean): RtMaterial {
  const color: V3 = [sheet[0], sheet[1], sheet[2]], through = !printed && sheet.every((v, i) => Math.abs(v - core[i]) < 1e-3);
  tornBand(color, core, 1, -1, 0, through);
  const of = front.coat || front.metal || front.flakeMm ? back : front;
  return { ...of, color, texture: undefined, print: undefined, coat: undefined };
}
