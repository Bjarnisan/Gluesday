/**
 * What fire does to a part that moves. A pin, a fold or a pocket that burnt away holds nothing any more: that part stands
 * still where it lies (it never swings on air). And a part with a hole in it takes the hole with it. Pure but for the canvas.
 */
import { decodeBurn, sampleBurn, type BurnMap } from '../model/burn';
import type { Layer, Project, Vec2 } from '../model/types';
import { holeRing } from '../holes/shape';
import { shapeIn } from '../holes/sheetOf';
import { apply, inv, layerToCard, mul, type Mat } from './frames';

const gone = (map: BurnMap | undefined, [x, y]: Vec2): boolean => {
  if (!map) return false;
  const g = decodeBurn(map);
  return sampleBurn(g, g.gone, x, y) > 0.5;
};

/** Is a hole poked here, wide enough that nothing holds on to its middle? */
const poked = (l: Pick<Layer, 'pokes'>, [x, y]: Vec2, p: Project): boolean => !!l.pokes?.list.some((q) => Math.hypot(q.x - x, q.y - y) < (0.4 * q.d * p.canvas.dpi) / 25.4);

/** Is there no paper left at this spot of the card, in the card itself or in one of `layers`? */
export function burntAt(p: Project, layers: readonly (Layer | undefined)[], at: Vec2): boolean {
  if (gone(p.burn, at) || poked(p, at, p)) return true;
  return layers.some((l) => !!l && ((!!l.burn && gone(l.burn, apply(inv(layerToCard(l)), at))) || (!!l.pokes && poked(l, apply(inv(layerToCard(l)), at), p))));
}

/**
 * A split pin needs paper round it: burnt when most of a ring about it (canvas px, radius `r`, wider than the pin's head,
 * which shields the dot under itself) is gone.
 */
export function pinBurnt(p: Project, layers: readonly (Layer | undefined)[], [x, y]: Vec2, r: number): boolean {
  const spots = Array.from({ length: 8 }, (_, i): Vec2 => [x + Math.cos((i * Math.PI) / 4) * r, y + Math.sin((i * Math.PI) / 4) * r]);
  return spots.filter((q) => burntAt(p, layers, q)).length >= 5;
}

/** A glued edge still holds when this share of the spots along it is there. */
export function edgeHolds(p: Project, layers: readonly (Layer | undefined)[], spots: readonly Vec2[], need = 0.35): boolean {
  return spots.filter((q) => !burntAt(p, layers, q)).length >= need * spots.length;
}

/**
 * Makes a cut-out picture see-through where its pieces are burnt. `toPicture` takes canvas px to the picture's px. A
 * picture is a copy of the card as drawn, so without this the table seen through a hole would move along with the part.
 */
export function punchPart(g: OffscreenCanvasRenderingContext2D, layers: readonly Layer[], toPicture: Mat, pxPerMm = 300 / 25.4): void {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  for (const l of layers) {
    for (const q of l.pokes?.list ?? []) {
      g.setTransform(...mul(toPicture, layerToCard(l)));
      g.beginPath();
      holeRing(q, shapeIn(q, { angle: l.grainAngle ?? 0, strength: 0.5 }), pxPerMm).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.fill();
    }
    if (!l.burn) continue;
    const map = decodeBurn(l.burn);
    const mask = new OffscreenCanvas(map.w, map.h);
    const m = mask.getContext('2d')!;
    const img = m.createImageData(map.w, map.h);
    for (let i = 0; i < map.w * map.h; i++) img.data[i * 4 + 3] = Math.max(0, Math.min(255, (map.gone[i] - 97) * 4));
    m.putImageData(img, 0, 0);
    g.setTransform(...mul(mul(toPicture, layerToCard(l)), [map.cell, 0, 0, map.cell, map.x0, map.y0]));
    g.drawImage(mask, 0, 0);
  }
  g.restore();
}
