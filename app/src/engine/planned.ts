/**
 * Where a piece is going to lie before it is cut. A piece just laid down is still in the worker's hands (a photo a second or more), and until
 * it is made there is no cut line to point at. So it is picked, framed and outlined by what is planned for it: the drawn line of a shape, the
 * subject of a cut-out photo with its margin, the box of a print or of lettering. The cut line takes over as soon as it is there.
 * Everything is in layer px, as the layer's own matrix without a build takes it (Engine.ts `layerMatrix(l, null)`).
 */
import type { MaskData } from '../assets/assetStore';
import { peekMaskData } from '../assets/assetStore';
import { unpackStroke } from '../build/drawing';
import { drawnShape } from '../build/shapes';
import { ellipseRing, offsetMask, padMask, traceMask, type Ring } from '../fonts/geom';
import { pointInRings } from '../geometry/polygon';
import { halfSize } from '../model/cardShapes';
import { resolveLook } from '../model/look';
import type { ImageLayer, Layer, Project } from '../model/types';
import { pxPerMm } from '../model/units';

/** One entry per piece of paper: its outline and the holes in it. */
export type Planned = Ring[][];

/** The long side of a subject as it is traced here (dots): a mm on a large photo, and done in a few ms. */
const TRACE = 160;

const box = (hw: number, hh: number): Planned => [[[[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]]];

/** The crop of the mask in few dots, each the mean of nine spots in it. */
function coarse(m: MaskData, crop: ImageLayer['crop'], w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let sum = 0;
      for (let k = 0; k < 9; k++) {
        const x = Math.floor(crop.x + ((i + ((k % 3) + 0.5) / 3) / w) * crop.w), y = Math.floor(crop.y + ((j + (Math.floor(k / 3) + 0.5) / 3) / h) * crop.h);
        if (x >= 0 && y >= 0 && x < m.width && y < m.height) sum += m.data[y * m.width + x];
      }
      out[j * w + i] = sum / 9;
    }
  return out;
}

const subjects = new WeakMap<MaskData, { key: string; rings: Ring[] }>();
/** The subject of a cut-out photo with its margin round it. */
function subjectOf(l: ImageLayer, mask: MaskData, marginPx: number): Ring[] {
  const w = l.crop.w * l.sourceScale, h = l.crop.h * l.sourceScale, k = Math.min(1, TRACE / Math.max(w, h));
  const key = [l.crop.x, l.crop.y, l.crop.w, l.crop.h, l.sourceScale, marginPx].join();
  const had = subjects.get(mask);
  if (had?.key === key) return had.rings;
  const gw = Math.max(2, Math.round(w * k)), gh = Math.max(2, Math.round(h * k)), more = Math.max(0, marginPx * k), pad = Math.ceil(more) + 2;
  const grown = offsetMask(padMask({ width: gw, height: gh, data: coarse(mask, l.crop, gw, gh) }, pad), more);
  const rings = traceMask(grown).map((r): Ring => r.map(([x, y]) => [((x - pad) / gw - 0.5) * w, ((y - pad) / gh - 0.5) * h]));
  subjects.set(mask, { key, rings });
  return rings;
}

const shapes = new WeakMap<Layer, Planned>();

/** What is planned for a paper piece or a line of writing; null for everything that needs no cutting, and for what has nothing on it. */
export function plannedOf(p: Project, l: Layer): Planned | null {
  if (l.kind === 'shape') {
    let is = shapes.get(l);
    if (!is) shapes.set(l, (is = drawnShape(l) ?? (l.snow ? box(l.width / 2, l.height / 2) : [[ellipseRing(0, 0, l.width / 2, l.height / 2, 48)]])));
    return is;
  }
  const mm = pxPerMm(p.canvas.dpi);
  if (l.kind === 'image') {
    // (a margin is as wide on the card at every size of the piece)
    const margin = (resolveLook(p, l).cut.marginMm * mm) / Math.max(1e-3, Math.abs(l.transform.scale));
    const mask = l.maskAssetId ? peekMaskData(l.maskAssetId) : null;
    if (mask) {
      const rings = subjectOf(l, mask, margin);
      return rings.length ? [rings] : null;
    }
    const more = l.maskAssetId ? 0 : Math.max(0, margin);
    return box((l.crop.w * l.sourceScale) / 2 + more, (l.crop.h * l.sourceScale) / 2 + more);
  }
  if (l.kind !== 'text') return null;
  if (l.written?.strokes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of l.written.strokes) {
      const { points, widthMm } = unpackStroke(s), r = widthMm / 2;
      for (const [x, y] of points) (x0 = Math.min(x0, x - r)), (y0 = Math.min(y0, y - r)), (x1 = Math.max(x1, x + r)), (y1 = Math.max(y1, y + r));
    }
    return x1 > x0 ? [[[[x0 * mm, y0 * mm], [x1 * mm, y0 * mm], [x1 * mm, y1 * mm], [x0 * mm, y1 * mm]]]] : null;
  }
  if (!l.text.trim()) return null;
  const [w, h] = halfSize({ ...l, transform: { ...l.transform, scale: 1, aspect: 1 } }, mm);
  // (handwriting is narrower than letters; the paper of a letter reaches a little above and below it)
  return box(l.written ? 0.7 * w : w, h + 0.15 * l.sizeMm * mm);
}

/** Is this spot (layer px) on what is planned? */
export const onPlanned = (is: Planned, x: number, y: number): boolean => is.some((rings) => pointInRings(x, y, rings));
