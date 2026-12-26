/**
 * The photo taken apart as a person with scissors and a second and third print would (docs/AUTO_CARD.md). The owner, 26 Dec: "remove
 * the front most item, for example a person standing in front of a tree, then we use image gen to fill in", then "cut out the entire
 * tree and glue it on again", so "we'll get the bumps from the person cutout laying on top of the tree".
 */
import { b64PngToMask, peelPhoto } from '../ai/client';
import type { Mask } from '../ai/maskOps';
import { maskToPngBlob } from '../assets/assetStore';
import type { Found, FoundPart } from './find';
import { gluedInOrder } from './order';

export interface Apart {
  /** What is printed on the card: the photo without any of the pieces. */
  behind: Blob;
  /** Pieces that something lies on, whole, and the picture in which they are. The others are cut from the photo itself. */
  whole: Map<FoundPart, { from: Blob; mask: Mask }>;
}

export async function takeApart(found: Found, chosen: readonly FoundPart[], signal?: AbortSignal): Promise<Apart> {
  const parts = gluedInOrder(found, chosen).reverse();
  const masks = parts.map((p) => p.fine());
  const got = await peelPhoto(found.file, await Promise.all(masks.map(maskToPngBlob)), { signal });
  const whole: Apart['whole'] = new Map();
  for (const [i, p] of got.pieces.entries()) if (p.picture && p.mask) whole.set(parts[i], { from: got.pictures[p.picture - 1]!, mask: await b64PngToMask(p.mask, masks[i].width, masks[i].height) });
  return { behind: got.pictures[got.pictures.length - 1]!, whole };
}
