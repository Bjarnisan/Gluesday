/**
 * Off (null), and nothing in the program sets it: only the script that records the examples for "should you see real hands when the card is
 * crumpled?" does (example.ts). Hands cut out of paper, paler shadows, or none.
 */
export type HandsShown = 'paper' | 'pale' | 'none';
let shown: HandsShown | null = null;
export const showHands = (h: HandsShown | null): void => void (shown = h);
export const handsShown = (): HandsShown | null => shown;