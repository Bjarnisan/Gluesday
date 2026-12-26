/**
 * The card's own picture as it was printed on the card: with the mark printedAs, a picture on uncoated paper has only a home
 * printer's colours (build/homeInk.ts), as the pieces cut from the same photo have (build/rasterize.ts). Every view takes the
 * card's picture from here, so all show the same.
 */
import { getAssetBitmap } from '../assets/assetStore';
import type { Project } from '../model/types';
import { applyHomeInk, printsDull } from './homeInk';

/** Which picture the card shows: changes with the photo, and with whether its paper takes the colours dull. Null: no photo. */
export function cardFaceKey(p: Pick<Project, 'background' | 'printedAs'>): string | null {
  const { imageAssetId: id, paper } = p.background;
  if (!id) return null;
  // (a card with a photo and print mode 'none' is shown as a photo print: render/Renderer.ts)
  return p.printedAs && printsDull(paper.type, paper.printMode === 'none' ? 'photo' : paper.printMode) ? `${id}|ink` : id;
}

const made = new Map<string, Promise<ImageBitmap>>();
/** Pixels done in one go. */
const SLICE = 1 << 18;
/** How many printed pictures are kept: a folded card's pages, and the card before it was changed. */
const KEPT = 6;

export function cardFace(p: Pick<Project, 'background' | 'printedAs'>): Promise<ImageBitmap> {
  const id = p.background.imageAssetId!, key = cardFaceKey(p)!;
  if (key === id) return getAssetBitmap(id);
  let face = made.get(key);
  if (!face) {
    face = getAssetBitmap(id).then(async (photo) => {
      const g = new OffscreenCanvas(photo.width, photo.height).getContext('2d', { willReadFrequently: true })!;
      g.drawImage(photo, 0, 0);
      const data = g.getImageData(0, 0, photo.width, photo.height);
      // (in slices, so that the program answers while a large photo is done)
      for (let at = 0, all = photo.width * photo.height; at < all; at += SLICE) {
        applyHomeInk(data.data, at, at + SLICE);
        await new Promise((go) => setTimeout(go, 0));
      }
      g.putImageData(data, 0, 0);
      return g.canvas.transferToImageBitmap();
    });
    made.set(key, face);
    face.catch(() => made.delete(key));
    if (made.size > KEPT) made.delete(made.keys().next().value!);
  }
  return face;
}
