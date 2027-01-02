/** Where a layer lies on the card, as a matrix. (A file of its own: what is built beside the engine asks it too.) */
import { mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type Mat3 } from '../render/glkit';
import type { BuiltLayer } from '../build/types';
import type { Layer } from '../model/types';
import { layerScaleXY } from './layerGeometry';

export function layerMatrix(layer: Layer, built: (Partial<BuiltLayer> & { buildScale: number }) | null | undefined): Mat3 {
  const t = layer.transform;
  const [kx, ky] = layerScaleXY(t, built ? built.buildScale : 1);
  let m = mat3Translate(t.x, t.y);
  m = mat3Mul(m, mat3Rotate(t.rotation));
  m = mat3Mul(m, mat3Scale(t.flipX ? -kx : kx, ky));
  return m;
}
