import { describe, expect, it } from 'vitest';
import { cardTargets, pieceTargets, snapMove, type SnapBox } from '../snap';

const W = 1500; // 5x7 in at 300 dpi
const H = 2100;
const M = 59; // 5 mm at 300 dpi
const card = cardTargets(W, H, M);

const box = (x0: number, y0: number, w: number, h: number): SnapBox => ({ x0, y0, x1: x0 + w, y1: y0 + h });

describe('snapMove', () => {
  it('snaps a piece centre to the card centre lines', () => {
    const b = box(400, 900, 200, 100); // centre (500, 950)
    const r = snapMove(b, 247, 98, card, 10); // centre would be (747, 1048) -> (750, 1050)
    expect(r.dx).toBe(250);
    expect(r.dy).toBe(100);
    expect(r.guides.map((g) => [g.axis, g.at, g.kind])).toEqual([
      ['x', 750, 'centre'],
      ['y', 1050, 'centre'],
    ]);
    // card guides run the full card
    expect(r.guides[0].from).toBe(0);
    expect(r.guides[0].to).toBe(H);
  });

  it('snaps edges to the 5 mm margins and the card edges', () => {
    const b = box(100, 100, 300, 200);
    // left edge 100 + (-37) = 63 -> margin at 59
    const r = snapMove(b, -37, 400, card, 6);
    expect(r.dx).toBe(-41);
    expect(r.guides[0]).toMatchObject({ axis: 'x', at: M, kind: 'margin', label: 'margin' });
    // right edge to the card edge: 400 + 1097 = 1497 -> 1500
    const r2 = snapMove(b, 1097, 400, card, 6);
    expect(r2.dx).toBe(1100);
    expect(r2.guides[0]).toMatchObject({ axis: 'x', at: W, kind: 'edge' });
  });

  it('leaves the move alone outside the tolerance', () => {
    const b = box(400, 900, 200, 100);
    const r = snapMove(b, 220, 37, card, 7);
    expect(r).toEqual({ dx: 220, dy: 37, guides: [] });
  });

  it('lines up with other pieces and joins their extent into the guide', () => {
    const other = box(900, 300, 100, 100); // left edge 900, centre (950, 350)
    const targets = [...card, ...pieceTargets([other])];
    const b = box(100, 1200, 60, 50);
    // left edge 100 + 797 = 897 -> 900 (piece edge); its centre/right (927/957) line up with nothing; vertical stays free
    const r = snapMove(b, 797, 13, targets, 5);
    expect(r.dx).toBe(800);
    const g = r.guides.find((x) => x.axis === 'x')!;
    expect(g.kind).toBe('piece-edge');
    expect(g.from).toBe(300); // the other piece's top
    expect(g.to).toBe(1263); // the moved piece's bottom
    expect(g.marks).toHaveLength(2);
  });

  it('prefers card lines over piece lines at the same distance', () => {
    const other = box(700, 100, 100, 100); // centre x 750 = card centre
    const targets = [...pieceTargets([other]), ...card];
    const r = snapMove(box(0, 900, 100, 100), 698, 0, targets, 5);
    expect(r.guides.find((g) => g.axis === 'x')!.kind).toBe('centre');
  });

  it('the card centre pulls a little harder than a slightly nearer piece edge', () => {
    const other = box(752, 100, 100, 100); // left edge 752
    const targets = [...card, ...pieceTargets([other])];
    // moved centre 744: card centre 750 is 6 away (weighted 4.2), the piece edge 752 is 8 away
    const r = snapMove(box(0, 900, 100, 100), 694, 0, targets, 10);
    expect(r.dx).toBe(700);
    expect(r.guides[0].kind).toBe('centre');
  });

  it('respects a locked axis (Shift-constrained drag)', () => {
    const b = box(400, 900, 200, 100);
    const r = snapMove(b, 247, 0, card, 10, { y: true });
    expect(r.dx).toBe(250);
    expect(r.dy).toBe(0);
    expect(r.guides).toHaveLength(1);
  });
});
