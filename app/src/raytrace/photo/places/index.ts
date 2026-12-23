/** What there is round the card in a photo beyond its table. Every part is off unless it is asked for, and then the photo is as it was, byte for byte. */
export interface Around {
  /** A room with somebody in it (around.ts). */
  room?: boolean;
}

export { furnish } from './around';
