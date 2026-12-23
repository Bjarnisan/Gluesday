/** All that is done with a redrawn picture before it is shown: put together with the exact one and compared with it (finish.worker.ts). */
import type { PixelImage } from '../../../engine/renderModes';
import { align } from './align';
import { sameness, type Sameness } from './check';
import { compose, detailBack } from './compose';
import type { Masks } from './keepMask';

/** `small`: how many times smaller than the exact photo it was drawn. */
export function finish(exact: PixelImage, redrawn: PixelImage, small: number, masks: Masks): { picture: PixelImage; found: Sameness } {
  const picture = compose(exact, detailBack(exact, align(exact, redrawn), small), masks);
  return { picture, found: sameness(exact, picture, masks.keep, masks.card) };
}
