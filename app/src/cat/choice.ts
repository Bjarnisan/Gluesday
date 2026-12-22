/**
 * The paper cat's two choices. They are remembered on this computer, never in the card: whether it may visit (yes unless told to
 * stay away) and whether it leaves glitter paw prints on the card (no unless turned on). Small: this loads with the app.
 */
import { create } from 'zustand';

export const CAT_KEY = 'gluesday.cat';
export const PRINTS_KEY = 'gluesday.catPrints';

export interface CatChoice {
  welcome: boolean;
  prints: boolean;
}

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const readChoice = (): CatChoice => ({ welcome: read(CAT_KEY) !== '0', prints: read(PRINTS_KEY) === '1' });

export const useCat = create<CatChoice>(() => readChoice());

export function setCat(which: keyof CatChoice, on: boolean): void {
  useCat.setState({ [which]: on });
  try {
    localStorage.setItem(which === 'welcome' ? CAT_KEY : PRINTS_KEY, on ? '1' : '0');
  } catch {
    /* kept for this session */
  }
}

export const CAT_TEXT = {
  heading: 'Paper cat',
  welcome: 'Paper cat may visit',
  welcomeHint: 'Now and then a cat cut out of paper strolls onto the desk. It leaves as soon as you type or click beside it, and it is never part of your card. Remembered on this computer',
  call: 'Call the cat now',
  callHint: 'It comes and sits on the desk beside your card',
  prints: 'Cat leaves glitter paw prints',
  printsHint: 'When it walks off by itself it leaves glitter paw prints on your card, as one layer you can undo or delete',
  stayAway: 'Tell it to stay away',
  tagPrints: 'Glitter paw prints on my card',
  away: 'The cat will stay away. View > Paper cat invites it back.',
  coming: 'The cat is on its way…',
  busy: 'The cat is waiting: close the box on screen first, then call it again.',
  noRoom: 'No room for the cat beside the card. Zoom out a little and call it again.',
} as const;
