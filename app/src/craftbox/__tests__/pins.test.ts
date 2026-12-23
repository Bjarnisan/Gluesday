import { describe, expect, it } from 'vitest';
import { createCraftLayer, craftSpec } from '../model';
import { backLayers } from '../backSide';
import { pinSprite } from '../pinSprite';
import { burnSprite } from '../../build/burnPiece';
import { encodeBurn, type BurnMap } from '../../model/burn';
import { createProject } from '../../model/factory';
import { foldCard, switchPage } from '../../model/pages';
import { aroundLines, gapMm, MOST_HOLES, pierce, prickHoles, punctureLayers, PUNCT_ID } from '../pins';
import type { CraftLayer, Layer, Vec2 } from '../../model/types';

const line: [number, number][][] = [[[0, 0], [100, 0]]];
const triples = (h: number[]) => Array.from({ length: h.length / 3 }, (_, i) => h.slice(3 * i, 3 * i + 3));
const steps = (h: number[]) => triples(h).slice(1).map((q, i) => Math.hypot(q[0] - h[3 * i], q[1] - h[3 * i + 1]));
const square: [number, number][][] = [[[10, 10], [40, 10], [40, 40], [10, 40]]];

describe('pin holes', () => {
  it('God-like pricks perfectly evenly', () => {
    const h = prickHoles({ lines: line, gap: 2.5, size: 1.05, skill: 1, seed: 5 });
    expect(h.length / 3).toBe(41);
    for (const d of steps(h)) expect(d).toBeCloseTo(2.5, 6);
    for (const [, y, r] of triples(h)) expect([y, r]).toEqual([0, 0.525]);
  });

  it('Daycare is uneven, tears holes and strays; Weekend crafter keeps to the line', () => {
    const child = prickHoles({ lines: line, gap: 2.5, size: 1.05, skill: 0, seed: 5 });
    const d = steps(child);
    expect(Math.max(...d) - Math.min(...d)).toBeGreaterThan(1.5);
    expect(child.length / 3).not.toBe(41);
    const usual = triples(prickHoles({ lines: line, gap: 2.5, size: 1.05, skill: 0.5, seed: 5 }));
    expect(usual).toHaveLength(41);
    for (const [, y] of usual) expect(Math.abs(y)).toBeLessThan(0.4);
  });

  it('closer to the right, never so close that holes run together', () => {
    expect(gapMm(1, 1.05)).toBeLessThan(gapMm(0, 1.05));
    expect(gapMm(1, 1.9)).toBeGreaterThanOrEqual(1.9 * 1.35);
  });

  it('keeps no more than the most a layer holds', () => {
    const many = Array.from({ length: 300 }, (_, i): [number, number][] => [[0, i * 3], [200, i * 3]]);
    expect(prickHoles({ lines: many, gap: 2, size: 1.05, skill: 0.5, seed: 1 }).length).toBe(MOST_HOLES * 3);
  });

  it('goes round a piece outside its edge, or through it inside', () => {
    const inBox = (q: readonly number[]) => q[0] > 10 && q[0] < 40 && q[1] > 10 && q[1] < 40;
    const out = aroundLines(square, false).flat();
    expect(out.length).toBeGreaterThan(20);
    expect(out.some(inBox)).toBe(false);
    expect(aroundLines(square, true).flat().every(inBox)).toBe(true);
  });

  it('goes through a piece that lies there, in the piece’s own coordinates', () => {
    const rings = square as unknown as Vec2[][];
    const got = pierce([20, 20, 1, 60, 60, 1], [{ id: 'p', rings, scale: 2, toLocal: (x, y) => [(x - 10) / 2, (y - 10) / 2] }]);
    expect(got.get('p')).toEqual([5, 5, 0.5]);
  });

  it('a pierced piece carries its holes only while the layer that made them is there and shown', () => {
    const pins = createCraftLayer('pins', 0, 0, { holes: [0, 0, 1] });
    const piece = { ...createCraftLayer('button', 50, 50), punctures: { [pins.id]: [1, 2, 0.5] } } as Layer;
    const got = punctureLayers({ layers: [pins, piece] }).get(piece.id)!;
    expect([got.id, got.holes, got.transform]).toEqual([piece.id + PUNCT_ID, [1, 2, 0.5], piece.transform]);
    expect(punctureLayers({ layers: [piece] }).size).toBe(0);
    expect(punctureLayers({ layers: [{ ...pins, visible: false }, piece] }).size).toBe(0);
  });
});

describe('pin holes and what happens to the card', () => {
  const pins = createCraftLayer('pins', 0, 0, { holes: [5, 5, 2, 30, 5, 2] });
  // the left half of a 40 x 10 box is burnt away
  const burnt = (): BurnMap => encodeBurn({ x0: 0, y0: 0, cell: 100, w: 4, h: 1, scorch: new Uint8Array(4), gone: Uint8Array.of(255, 255, 0, 0), melt: new Uint8Array(4) });

  it('a hole whose paper is burnt away is gone, for the candle too', () => {
    const got = burnSprite(pinSprite([50, 50, 2, 350, 50, 2], 10), { map: burnt(), buildScale: 1, pxPerMm: 10, tag: '' }, true);
    expect(Array.from(got.holes!)).toEqual([350, 50, 2]);
  });

  it('holes through a piece are burnt and stained as the piece is', () => {
    const burn = burnt();
    const piece = { ...createCraftLayer('button', 50, 50), punctures: { [pins.id]: [1, 2, 0.5] }, burn } as Layer;
    expect(punctureLayers({ layers: [pins, piece] }).get(piece.id)!.burn).toBe(burn);
  });

  it('on a card that opens, the other side of the leaf shows them left for right', () => {
    const p = switchPage(foldCard(createProject(), 'side'), 'inside-left');
    const front = { ...p, sewnBack: undefined, opening: { ...p.opening!, parked: { ...p.opening!.parked, front: { ...p.opening!.parked.front!, layers: [pins] } } } };
    const [back] = backLayers(front) as CraftLayer[];
    expect(back.transform.x).toBe(p.canvas.widthPx - pins.transform.x);
    expect(craftSpec(front, back, 1).holes).toEqual([-5, 5, 2, -30, 5, 2]);
  });

  it('on a top fold, the inside top shows the front top for bottom, the inside bottom shows the back left for right', () => {
    for (const [from, open, mirror] of [['front', 'inside-left', 'y'], ['back', 'inside-right', 'x']] as const) {
      const p = switchPage(foldCard(createProject(), 'top'), open);
      const q = { ...p, sewnBack: undefined, opening: { ...p.opening!, parked: { ...p.opening!.parked, [from]: { ...(p.opening!.parked[from] ?? { face: p.opening!.parked.front!.face }), layers: [pins] } } } };
      const [back] = backLayers(q) as CraftLayer[];
      expect(back, from).toBeDefined();
      expect([back.transform.x, back.transform.y], from).toEqual(mirror === 'x' ? [p.canvas.widthPx - pins.transform.x, pins.transform.y] : [pins.transform.x, p.canvas.heightPx - pins.transform.y]);
    }
  });
});
