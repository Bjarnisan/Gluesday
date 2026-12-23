/** "Move them inside" (CUT-193): the shortest way in, smaller only without room, never too small to read, and nothing else is touched. */
import { describe, expect, it } from 'vitest';
import { pointInRing } from '../../geometry/polygon';
import { drawnShape, type CardShapeKind } from '../cardShapes';
import { createProject, createShapeLayer, createTextLayer } from '../factory';
import { atEdge, carriedOutlines, moveInside } from '../inside';
import type { ID, Layer, Project } from '../types';

type P2 = [number, number];
/** A card of these pieces; every piece is a box of w x h mm round its place. */
function card(kind: CardShapeKind, pieces: { x: number; y: number; w: number; h: number; text?: string; locked?: boolean; out?: boolean; mm?: number }[]) {
  const p: Project = createProject({ styleId: 'cutglue' }), { widthPx: W, heightPx: H, dpi } = p.canvas, mm = dpi / 25.4, boxes = new Map<ID, P2[][]>();
  p.background = { ...p.background, shape: { v: 1, kind: kind as 'heart' } };
  p.layers = pieces.map((q) => {
    const l: Layer = q.text ? createTextLayer(p, q.text) : createShapeLayer(p, 'star'), x = q.x * W, y = q.y * H;
    l.transform = { ...l.transform, x, y, rotation: 0, scale: 1 };
    if (l.kind === 'text') l.sizeMm = q.mm ?? 12;
    if (q.locked) l.locked = true;
    if (q.out) l.overEdge = 'out';
    boxes.set(l.id, [[[-q.w, -q.h], [q.w, -q.h], [q.w, q.h], [-q.w, q.h]].map(([a, b]): P2 => [x + (a * mm) / 2, y + (b * mm) / 2])]);
    return l;
  });
  return { p, mm, W, H, outlines: (id: ID) => boxes.get(id) ?? [], rings: drawnShape(p.background.shape!, W, H, mm).rings };
}
const run = (c: ReturnType<typeof card>) => {
  const r = moveInside(c.p, c.outlines, c.rings), after = carriedOutlines(c.p, c.outlines, r.transforms);
  return { r, after, inside: (i: number) => after.outlines(c.p.layers[i].id)[0].every(([x, y]) => pointInRing(x, y, c.rings[0])) };
};

describe('pieces and the edge of a card with a shape', () => {
  it('moves only what is cut off, all of it inside, and at its own size where there is room', () => {
    const c = card('heart', [{ x: 0.5, y: 0.4, w: 30, h: 30 }, { x: 0.06, y: 0.12, w: 16, h: 16 }, { x: 0.93, y: 0.9, w: 18, h: 18 }]);
    expect(atEdge(c.p, c.outlines, c.rings).cut).toHaveLength(2);
    const { r, after, inside } = run(c);
    expect([...r.transforms.keys()].sort()).toEqual([c.p.layers[1].id, c.p.layers[2].id].sort());
    expect([inside(1), inside(2)]).toEqual([true, true]);
    expect(r.smaller).toHaveLength(0);
    for (const t of r.transforms.values()) expect(t.scale).toBe(1);
    expect(atEdge(after.project, after.outlines, c.rings).cut).toHaveLength(0);
    // (the one at the top stays at the top, the other one at the bottom right)
    const [a, b] = [1, 2].map((i) => r.transforms.get(c.p.layers[i].id)!);
    expect(a.x).toBeLessThan(0.4 * c.W);
    expect(a.y).toBeLessThan(0.4 * c.H);
    expect(b.x).toBeGreaterThan(0.4 * c.W);
    expect(b.y).toBeGreaterThan(0.5 * c.H);
  });
  it('does not land on a neighbour while there is room beside it', () => {
    const c = card('heart', [{ x: 0.5, y: 0.45, w: 40, h: 40 }, { x: 0.1, y: 0.75, w: 14, h: 14 }]), { after } = run(c);
    const [[big], [small]] = c.p.layers.map((l) => after.outlines(l.id));
    expect(small.some(([x, y]) => pointInRing(x, y, big))).toBe(false);
  });
  it('makes words smaller when they have no room, but never below what can be read', () => {
    const wide = card('star', [{ x: 0.5, y: 0.95, w: 118, h: 12, text: 'MERRY XMAS' }]), { r, inside } = run(wide), l = wide.p.layers[0];
    expect(inside(0)).toBe(true);
    expect(r.smaller).toHaveLength(1);
    expect(r.transforms.get(l.id)!.scale * 12).toBeGreaterThanOrEqual(4 - 1e-6);
    // (letters that are small already stay as they are, and it is said that they have no room)
    const tiny = card('star', [{ x: 0.5, y: 0.95, w: 200, h: 4, text: 'A VERY LONG WISH', mm: 4 }]), q = run(tiny).r;
    expect(q.transforms.size).toBe(0);
    expect(q.noRoom).toHaveLength(1);
  });
  it('leaves what is locked, and a band across the whole card', () => {
    const c = card('heart', [{ x: 0.06, y: 0.12, w: 16, h: 16, locked: true }, { x: 0.5, y: 0.93, w: 500, h: 20 }]), { r } = run(c);
    expect(r.transforms.size).toBe(0);
    expect(r.held).toHaveLength(1);
    expect(atEdge(c.p, c.outlines, c.rings).cut).toHaveLength(1);
  });
  it('a piece that sticks out may, until less than a quarter of it is glued on; then it goes only so far in that it holds', () => {
    const W = card('stamp', []).W, mm = card('stamp', []).mm, at = (on: number) => 1 - (on - 0.5) * ((40 * mm) / W);
    const good = card('stamp', [{ x: at(0.5), y: 0.5, w: 40, h: 20, out: true }]), bad = card('stamp', [{ x: at(0.1), y: 0.5, w: 40, h: 20, out: true }]);
    expect(atEdge(good.p, good.outlines, good.rings)).toEqual({ cut: [], lost: new Set(), hanging: [] });
    expect(atEdge(bad.p, bad.outlines, bad.rings).hanging).toHaveLength(1);
    const { r, inside } = run(bad), x = r.transforms.get(bad.p.layers[0].id)!.x;
    expect(inside(0)).toBe(false);
    expect(x).toBeLessThan(at(0.5) * W);
    expect(x).toBeGreaterThan(at(0.75) * W);
  });
  it('is the same every time', () => {
    const make = () => run(card('tree', [{ x: 0.1, y: 0.2, w: 20, h: 20 }, { x: 0.9, y: 0.3, w: 20, h: 26 }])).r;
    expect([...make().transforms.values()]).toEqual([...make().transforms.values()]);
  });
});
