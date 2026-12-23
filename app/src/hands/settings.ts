/**
 * View > Show hands: hands cut out of card do the work in the animations. A preference of whoever sits here, kept in this browser and never
 * in a card; off at first. Only this file is loaded at the start: the hands themselves come when the first one is needed.
 */
import { create } from 'zustand';
import { prefersReducedMotion } from '../ui/kit/useExit';

export const HANDS_KEY = 'gluesday.showHands';
export const HANDS_CARD_KEY = 'gluesday.handsCard';

/** Card from the craft box. None of them stands for anybody's skin. */
export const HAND_CARDS = {
  orange: { name: 'Orange card', hand: '#e9a86b', sleeve: '#b8322f' },
  blue: { name: 'Blue card', hand: '#7fa9d6', sleeve: '#2f4f86' },
  green: { name: 'Green card', hand: '#93bf7d', sleeve: '#8c3b52' },
  pink: { name: 'Pink card', hand: '#eba0b4', sleeve: '#5b4a86' },
  kraft: { name: 'Brown paper', hand: '#c79f72', sleeve: '#3f6f5c' },
} as const;
export type HandCard = keyof typeof HAND_CARDS;

export interface HandSettings {
  on: boolean;
  card: HandCard;
}

const read = (key: string): string | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* kept for this session */
  }
};
const cardOf = (v: string | null): HandCard => (v && Object.hasOwn(HAND_CARDS, v) ? (v as HandCard) : 'orange');

export const useHands = create<HandSettings>(() => ({ on: read(HANDS_KEY) === '1', card: cardOf(read(HANDS_CARD_KEY)) }));

export function setShowHands(on: boolean): void {
  useHands.setState({ on });
  keep(HANDS_KEY, on ? '1' : '0');
}
export function setHandCard(card: HandCard): void {
  useHands.setState({ card });
  keep(HANDS_CARD_KEY, card);
}

/** Whether an animation that starts now shows hands (never for somebody who asked for less motion). */
export const handsWanted = (): boolean => useHands.getState().on && !prefersReducedMotion();

/** Whether what is made to be sent shows hands: a page or a film. The switch alone says so; a maker who wants less motion still sends moving things. */
export const handsSent = (): boolean => useHands.getState().on;

let holding = false;
/** Runs an edit that puts down what the pointer had hold of: the hand is at the piece already, so none has to come with it. */
export function fromTheHand<T>(fn: () => T): T {
  holding = true;
  try {
    return fn();
  } finally {
    holding = false;
  }
}
export const isFromTheHand = (): boolean => holding;
let waiting: (() => void) | null = null;
/** The card has drawn the piece now: until then whoever had it goes on showing it. One listener: the desk. */
export const onTaken = (fn: (() => void) | null): void => void (waiting = fn);
export const taken = (): void => waiting?.();

export const HANDS_TEXT = {
  show: 'Show hands',
  showHint: 'Hands cut out of card do the work: they place and move pieces, hold the pens and the glue, and crumple the card',
  card: 'Card for the hands',
} as const;
