/** What painting a piece needs to have read before, in the page and in a worker alike: the letters of a printed page (printedPage.ts), loaded with the first piece that has one. */
import type { PieceLook } from '../model/types';

type Painter = typeof import('./printedPage').paintPage;
let painter: Painter | null = null;
let asked: Promise<void> | null = null;

/** To be waited for before a piece with this look is painted. A page whose letters cannot be read stays blank; the next piece asks again. */
export async function readyToPrint(look: PieceLook): Promise<void> {
  if (look.paper.used !== 'page' || painter) return;
  asked ??= import('./printedPage').then(async (m) => { await m.pageReady(); painter = m.paintPage; }).catch((e) => { asked = null; console.warn('the printed page could not be read', e); });
  await asked;
}
export const paintsPage = (): Painter | null => painter;
