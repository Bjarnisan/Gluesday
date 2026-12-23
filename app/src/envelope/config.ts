/** What the app hands to the envelope page. Types only: both the app (export) and the page (player/) read it. */
import type { PackedHands } from '../hands/received';

export interface EnvelopeTextures {
  /** The addressed side. */
  front: string;
  /** The side with the flap, outside. */
  outer: string;
  inner: string;
  flapOut: string;
  flapIn: string;
}

export interface EnvelopeConfig {
  v: 1;
  /** Card skill, 0 (Daycare) .. 1 (God-like). */
  skill: number;
  seed: number;
  /** Envelope size in page units (card long side = 148), and its flap. */
  w: number;
  h: number;
  flap: number;
  /** The card inside: long and short side in page units; `portrait` = its long side is upright. */
  long: number;
  short: number;
  portrait: boolean;
  /** The card has glitter on it: some spills out. */
  glitter: boolean;
  /** Paper colour of the envelope (flecks that come off when it tears). */
  paper: string;
  tex: EnvelopeTextures;
  /** The maker shows hands: pictures of theirs (View > Show hands). */
  hands?: PackedHands;
}

/** The card's long side inside the page, in page units. */
export const LONG = 148;

/** Envelope and card sizes in page units for a card of `cardW` x `cardH` mm. */
export function envelopeSize(cardW: number, cardH: number): Pick<EnvelopeConfig, 'w' | 'h' | 'flap' | 'long' | 'short' | 'portrait'> & { mmPerUnit: number } {
  const long = Math.max(cardW, cardH);
  const short = LONG * Math.max(0.45, Math.min(1, Math.min(cardW, cardH) / long));
  const h = Math.round(short + 10);
  return { w: LONG + 16, h, flap: Math.round(Math.min(90, 0.6 * h)), long: LONG, short, portrait: cardH >= cardW, mmPerUnit: long / LONG };
}

/** Half the width of the back flap, `d` units down from its hinge. */
export const flapHalf = (d: number, w: number, flap: number): number => (w / 2) * (1 - 0.86 * (d / flap) ** 1.15) * Math.sqrt(Math.min(1, Math.max(0, (flap - d) / 7)) * 0.9 + 0.1);
