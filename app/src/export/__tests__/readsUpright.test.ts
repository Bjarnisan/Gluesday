/**
 * The printed card, folded in numbers: each page's "up" and "right" are followed from the PDF page, through the printer
 * turning the sheet over, through the fold, to the eye of the person holding the card.
 */
import { describe, expect, it } from 'vitest';
import { foldLayout, panelOf, type Face, type FoldLayout } from '../fold';

/** x right, y down, z towards the reader: as the outside of the sheet lies when it comes out of the printer. */
type V = [number, number, number];
type Placed = { at: V; up: V; right: V; out: V };

/** The sheet's edge the printer turns it on decides the axis: the short edge of a landscape sheet stands upright. */
const axisOf = (l: FoldLayout, edge: 'short' | 'long'): 'upright' | 'across' => ((edge === 'short') === l.sheetW > l.sheetH ? 'upright' : 'across');

/** Where a printed face is on the paper (both sides of it). */
function printed(l: FoldLayout, face: Face, edge: 'short' | 'long'): Placed {
  const p = panelOf(l, face);
  const k = p.turned ? -1 : 1;
  let x = p.box.x + p.box.w / 2, y = p.box.y + p.box.h / 2;
  let up: V = [0, -k, 0], right: V = [k, 0, 0];
  if (p.page === 1) {
    // the second page is printed on the back: the sheet was turned over about the printer's axis
    if (axisOf(l, edge) === 'upright') [x, right, up] = [l.sheetW - x, [-right[0], right[1], 0], [-up[0], up[1], 0]];
    else [y, right, up] = [l.sheetH - y, [right[0], -right[1], 0], [up[0], -up[1], 0]];
  }
  return { at: [x, y, 0], up, right, out: [0, 0, p.page === 0 ? 1 : -1] };
}

/** Half a turn about the fold (or the line `at` parallel to it). */
function half(l: FoldLayout, f: Placed): Placed {
  const i = l.fold === 'side' ? 0 : 1;
  const middle = i === 0 ? l.flat.x + l.flat.w / 2 : l.flat.y + l.flat.h / 2;
  const turn = (v: V): V => (i === 0 ? [-v[0], v[1], -v[2]] : [v[0], -v[1], -v[2]]);
  const d = turn([f.at[0] - (i === 0 ? middle : 0), f.at[1] - (i === 1 ? middle : 0), f.at[2]]);
  return { at: [d[0] + (i === 0 ? middle : 0), d[1] + (i === 1 ? middle : 0), d[2]], up: turn(f.up), right: turn(f.right), out: turn(f.out) };
}

/** Is the face on the front's half of the sheet (the cover)? */
const onCover = (l: FoldLayout, face: Face) => face === 'front' || (face !== 'back' && face === insideOfCover(l));
const insideOfCover = (l: FoldLayout): Face => {
  const front = printed(l, 'front', l.flip).at;
  return (['insideLeft', 'insideRight'] as const).find((f) => Math.hypot(printed(l, f, l.flip).at[0] - front[0], printed(l, f, l.flip).at[1] - front[1]) < 1e-6)!;
};

/** Closed: the cover stays facing the reader, the other half goes behind it. */
const closed = (l: FoldLayout, face: Face, edge: 'short' | 'long') => (onCover(l, face) ? printed(l, face, edge) : half(l, printed(l, face, edge)));

/**
 * What the reader sees of a face: whether it faces them, and which way its top and its right-hand side point on their
 * eye's own screen (x right, y down).
 */
function seen(l: FoldLayout, face: Face, edge: 'short' | 'long'): { faces: boolean; up: number[]; right: number[]; at: V } {
  let f = closed(l, face, edge);
  // back: the closed card (standing on its fold or not) is turned round sideways, about an upright line
  const round = face === 'back';
  // inside: the cover is lifted up (swung to the left) about the fold
  if (face === 'insideLeft' || face === 'insideRight') f = onCover(l, face) ? half(l, f) : f;
  const view = (v: V) => [round ? -v[0] : v[0], v[1]].map((n) => n + 0);
  return { faces: (round ? -f.out[2] : f.out[2]) > 0, up: view(f.up), right: view(f.right), at: f.at };
}

const UPRIGHT = { faces: true, up: [0, -1], right: [1, 0] };
const FACES: Face[] = ['front', 'insideLeft', 'insideRight', 'back'];

describe.each([
  ['side fold, landscape sheet', 'side', 127, 178, 'short'],
  ['side fold, upright sheet', 'side', 60, 200, 'long'],
  ['top fold, upright sheet', 'top', 178, 127, 'short'],
  ['top fold, landscape sheet', 'top', 200, 60, 'long'],
] as const)('%s', (_name, fold, w, h, flip) => {
  for (const sheet of ['a4', 'letter', null] as const) {
    const l = foldLayout(w, h, sheet, 8, fold);

    it(`${sheet ?? 'print shop'}: all four pages read upright in use`, () => {
      if (sheet) expect(l.flip).toBe(flip);
      for (const face of FACES) expect(seen(l, face, l.flip), face).toMatchObject(UPRIGHT);
      // inside: the cover's inside is the left (upper) page
      expect(insideOfCover(l)).toBe('insideLeft');
      const i = fold === 'side' ? 0 : 1;
      expect(seen(l, 'insideLeft', l.flip).at[i]).toBeLessThan(seen(l, 'insideRight', l.flip).at[i]);
    });

    it(`${sheet ?? 'print shop'}: the wrong edge in the printer turns the inside upside down, so the edge is named`, () => {
      const other = l.flip === 'short' ? 'long' : 'short';
      for (const face of ['front', 'back'] as const) expect(seen(l, face, other)).toMatchObject(UPRIGHT);
      for (const face of ['insideLeft', 'insideRight'] as const) expect(printed(l, face, other).up).not.toEqual(printed(l, face, l.flip).up);
    });
  }
});
