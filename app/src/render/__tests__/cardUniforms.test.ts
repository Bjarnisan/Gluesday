/**
 * The card is drawn first, with the same program as the pieces. A uniform that only the pieces set keeps the value of the last
 * piece of the frame before, so the card would change with whatever lies on top (thin paper made it see-through) and look
 * different in the first frame after the renderer starts.
 */
import { expect, it } from 'vitest';
import src from '../Renderer.ts?raw';

/** The uniforms set by name between a marker and the draw that follows it. */
function setBetween(marker: string): Set<string> {
  const from = src.indexOf(marker);
  expect(from, marker).toBeGreaterThan(0);
  return new Set([...src.slice(from, src.indexOf('kit.drawQuad();', from)).matchAll(/\.(?:f|i|fv|f3v|f4v|tex|mat3)\('(u_\w+)'/g)].map((m) => m[1]));
}

it('the card sets every uniform a piece sets', () => {
  const card = setBetween('// ---- background card');
  const piece = setBetween('const prog = this.pieceFor(paper, print, transmit, pieceProg);');
  expect(piece.size).toBeGreaterThan(30);
  expect([...piece].filter((n) => !card.has(n))).toEqual([]);
});
