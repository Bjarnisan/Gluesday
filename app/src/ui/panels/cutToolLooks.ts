/** The small picture and the short name of each cutting tool, for the chips to pick one with. */
import type { CutToolId } from '../../model/types';
import type { IconName } from '../kit';

export const CUT_ICON: Record<CutToolId, IconName> = {
  scissors: 'scissors',
  knife: 'knife',
  torn: 'torn',
  burned: 'flame',
  folded: 'fold',
  pinking: 'pinking',
  deckle: 'deckle',
  laser: 'laser',
};

export const CUT_SHORT: Record<CutToolId, string> = {
  scissors: 'Scissors',
  knife: 'Knife',
  torn: 'Torn',
  burned: 'Burned',
  folded: 'Folded',
  pinking: 'Pinking',
  deckle: 'Deckle',
  laser: 'Laser',
};
