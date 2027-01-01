/**
 * A card that opens, with a hole burnt through its front or back: what shows through is the inside page that lies
 * behind that face when the card is shut. It is a picture of that page, made by a second engine off screen (loaded
 * only when there is such a hole).
 */
import { openPage, pageContent, pageProject, type PageId } from '../model/pages';
import type { Project } from '../model/types';
import { asStraight } from '../model/cardShapes';
import { hasHoles } from '../model/burn';

/** The inside page one sees through a hole burnt in the open page, when the card is shut; null: the open page is inside. */
export function seenThrough(p: Project): PageId | null {
  if (!p.opening) return null;
  // (shut, the front's own other face, inside left, lies on the inside right: that is what shows through; for both folds)
  if (openPage(p) === 'front') return 'inside-right';
  if (openPage(p) === 'back') return 'inside-left';
  return null;
}

let key: unknown[] = [];
let image: ImageBitmap | null = null;
let pending: Promise<void> | null = null;

/** The picture to show through, if it is needed and ready. Starts making it when it is needed and not ready. */
export function underImage(p: Project, ready: () => void): ImageBitmap | null {
  const page = seenThrough(p);
  if (!page || !hasHoles(p.burn)) return null;
  const content = p.opening!.parked[page];
  const next = [p.id, page, content?.layers, content?.face.color, content?.face.imageAssetId, content?.burn, content?.pokes, p.background.paper, p.lighting, p.styleId, p.background.shape];
  if (next.length !== key.length || next.some((v, i) => v !== key[i])) {
    key = next;
    pending = make(p, page)
      .then((bmp) => {
        if (key !== next) return;
        image = bmp;
        ready();
      })
      .catch((e) => console.error('the inside page could not be pictured', e));
  }
  return image;
}

export const underReady = (): Promise<void> => pending ?? Promise.resolve();

/**
 * The same picture for a file of the front or the back on its own (export/through.ts): made to order, `widthPx` wide at most, and
 * beside the one the view keeps. Null: no page lies behind `of`.
 */
export async function pictureBehind(p: Project, of: PageId, widthPx: number): Promise<ImageBitmap | null> {
  const page = of === 'front' ? 'inside-right' : of === 'back' ? 'inside-left' : null;
  return p.opening && page ? make(p, page, widthPx) : null;
}

async function make(p: Project, page: PageId, widthPx = 1400): Promise<ImageBitmap> {
  const { createOffscreenEngine } = await import('../engine/offscreen');
  const one = asStraight(pageProject(p, page));
  const face = pageContent(p, page).face;
  const copy: Project = {
    ...one,
    background: { ...one.background, color: face.color },
    finish: { mode: 'clean', vignette: 0, grain: 0, showSurface: false, paperTexture: p.finish.paperTexture },
  };
  const off = createOffscreenEngine();
  off.engine.shapes = true;
  try {
    await off.follow();
    off.engine.setProject(copy);
    await off.engine.piecesReady();
    const png = await off.engine.exportPng(Math.min(1, widthPx / copy.canvas.widthPx));
    return await createImageBitmap(png);
  } finally {
    off.dispose();
  }
}
