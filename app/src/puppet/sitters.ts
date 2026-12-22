/**
 * What on a card can sing: a picture piece, or the photo the card itself is printed with ("New card from my own photo"
 * makes that one). And the lettering whose letters can jump. Light: the film window needs it before the film is loaded.
 */
import { isOfTheCard } from '../model/candle';
import { framingOf, pictureRect } from '../model/cardFraming';
import { groupIndex } from '../model/groups';
import { inLetters } from '../film/plan';
import type { ImageLayer, Project, TextLayer } from '../model/types';
import type { P } from './face';

export interface Sitter {
  /** A layer's id; '' = the card's own picture. */
  id: string;
  name: string;
  assetId: string;
  maskAssetId: string | null;
  /** The part of the picture that is on the card, source px. */
  crop: { x: number; y: number; w: number; h: number };
  source: { width: number; height: number };
  /** Fractions of the source picture -> canvas px, as it lies on the card. */
  onCanvas: (p: P) => P;
  /** How much of the card it covers, canvas px². */
  area: number;
}

function ofLayer(p: Project, l: ImageLayer, i: number): Sitter | null {
  const source = p.assets[l.sourceAssetId];
  if (!source?.width) return null;
  const t = l.transform, c = Math.cos(t.rotation), s = Math.sin(t.rotation);
  return {
    id: l.id,
    name: l.name || `Picture ${i + 1}`,
    assetId: l.sourceAssetId,
    maskAssetId: l.maskAssetId,
    crop: l.crop,
    source,
    area: l.crop.w * l.crop.h * (l.sourceScale * t.scale) ** 2,
    onCanvas: ([u, v]) => {
      const x = (u * source.width - (l.crop.x + l.crop.w / 2)) * l.sourceScale * t.scale * (t.flipX ? -1 : 1);
      const y = (v * source.height - (l.crop.y + l.crop.h / 2)) * l.sourceScale * t.scale;
      return [t.x + c * x - s * y, t.y + s * x + c * y];
    },
  };
}

function ofCard(p: Project): Sitter | null {
  const id = p.background.imageAssetId;
  const source = id ? p.assets[id] : undefined;
  if (!id || !source?.width) return null;
  const W = p.canvas.widthPx, H = p.canvas.heightPx;
  const r = pictureRect(source.width, source.height, W, H, framingOf(p.background));
  return {
    id: '',
    name: 'The photo of the card',
    assetId: id,
    maskAssetId: null,
    crop: { x: (-r.x / r.w) * source.width, y: (-r.y / r.h) * source.height, w: (W / r.w) * source.width, h: (H / r.h) * source.height },
    source,
    area: W * H,
    onCanvas: ([u, v]) => [r.x + u * r.w, r.y + v * r.h],
  };
}

/** The biggest first. */
export function sitters(p: Project): Sitter[] {
  const groups = groupIndex(p);
  const all = p.layers.filter((l): l is ImageLayer => l.kind === 'image' && groups.visible(l) && !isOfTheCard(l)).map((l, i) => ofLayer(p, l, i));
  return [...all, ofCard(p)].filter((s): s is Sitter => !!s).sort((a, b) => b.area - a.area);
}

/** Lettering whose letters are pieces of their own. */
export const letterings = (p: Project): TextLayer[] => {
  const groups = groupIndex(p);
  return p.layers.filter((l): l is TextLayer => l.kind === 'text' && groups.visible(l) && inLetters(l));
};
