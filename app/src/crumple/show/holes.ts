/**
 * A card with holes burnt in it: the picture on the moving sheet is see-through there, so the ball does not show paper that
 * is gone. What was stuck over a hole since (or cannot burn) is still there.
 */
import { bakeCardBurn } from '../../build/burnPiece';
import { engine, layerMatrix } from '../../engine/Engine';
import { fireOf, hasHoles } from '../../model/burn';
import { cardHoles, stampHoles, withHoles } from '../../holes/drawn';
import { groupIndex } from '../../model/groups';
import type { Project } from '../../model/types';
import { mat3Apply } from '../../render/glkit';

export async function punchHoles(picture: ImageBitmap, p: Project): Promise<ImageBitmap> {
  const { burn, canvas } = withHoles(p);
  if (!burn || !hasHoles(burn)) return picture;
  const { width: w, height: h } = picture;
  const k = w / canvas.widthPx;
  const mask = new OffscreenCanvas(w, h);
  const m = mask.getContext('2d')!;
  const { mul } = bakeCardBurn(burn, w, h, k, (canvas.dpi / 25.4) * k, false);
  // (poked ones are too small for the fire's own mask)
  if (burn.pokes) stampHoles(cardHoles(p, burn.pokes, fireOf(burn)), 0, 0, k, w, h, (at, open) => (mul[4 * at + 3] = Math.max(mul[4 * at + 3], 255 * open)));
  m.putImageData(new ImageData(new Uint8ClampedArray(mul), w, h), 0, 0);
  m.globalCompositeOperation = 'destination-out';
  m.setTransform(k, 0, 0, k, 0, 0);
  const gi = groupIndex(p);
  for (const l of p.layers) {
    const built = gi.visible(l) && !l.burn ? engine.builder.latest(l.id) : null;
    if (!built) continue;
    const t = layerMatrix(l, built);
    for (const piece of built.pieces) {
      m.beginPath();
      for (const ring of piece.rings) {
        ring.forEach(([x, y], i) => (i ? m.lineTo(...(mat3Apply(t, x, y) as [number, number])) : m.moveTo(...(mat3Apply(t, x, y) as [number, number]))));
        m.closePath();
      }
      m.fill('evenodd');
    }
  }
  const out = new OffscreenCanvas(w, h);
  const g = out.getContext('2d')!;
  g.drawImage(picture, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(mask, 0, 0);
  picture.close();
  return createImageBitmap(out);
}
