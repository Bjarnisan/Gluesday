/**
 * A card that opens, with a hole burnt through its front or back: what shows through is the inside page that lies
 * behind that face when the card is shut. It is a picture of that page, made by a second engine off screen (loaded
 * only when there is such a hole).
 */
import { openPage, pageContent, pageProject, type PageId } from '../model/pages';
import type { Project } from '../model/types';
import { hasHoles } from '../model/burn';

function facing(p: Project): PageId | null {
  const o = p.opening;
  if (!o) return null;
  const side = o.fold === 'side';
  if (openPage(p) === 'front') return side ? 'inside-right' : 'inside-left';
  if (openPage(p) === 'back') return side ? 'inside-left' : 'inside-right';
  return null;
}

let key: unknown[] = [];
let image: ImageBitmap | null = null;
let pending: Promise<void> | null = null;

/** The picture to show through, if it is needed and ready. Starts making it when it is needed and not ready. */
export function underImage(p: Project, ready: () => void): ImageBitmap | null {
  const page = facing(p);
  if (!page || !hasHoles(p.burn)) return null;
  const content = p.opening!.parked[page];
  const next = [p.id, page, content?.layers, content?.face.color, content?.face.imageAssetId, content?.burn, p.background.paper, p.lighting, p.styleId, p.background.shape];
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

async function make(p: Project, page: PageId): Promise<ImageBitmap> {
  const { createOffscreenEngine } = await import('../engine/offscreen');
  const one = pageProject(p, page);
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
    const png = await off.engine.exportPng(Math.min(1, 1400 / copy.canvas.widthPx));
    return await createImageBitmap(png);
  } finally {
    off.dispose();
  }
}
