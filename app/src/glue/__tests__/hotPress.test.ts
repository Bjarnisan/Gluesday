import { describe, expect, it } from 'vitest';
import { GlueField } from '../field';
import { END_NEAT, endKind } from '../hotEnds';
import { pressField } from '../hotPress';
import { beadHand } from '../strokeHand';
import { buildHotLayerMap } from '../strokes';

const PPM = 300 / 25.4;
const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const bead = { points: [[10, 20], [25, 20], [40, 20], [55, 20]].map(([x, y]) => [x * PPM, y * PPM] as [number, number]), widthMm: 4 };

/** Cells inside the glue in one column of a hot map (x in mm), as a count. */
function widthAt(m: NonNullable<ReturnType<typeof buildHotLayerMap>>, xMm: number): number {
  const x = Math.floor((xMm * PPM - m.x0) / m.cell);
  let n = 0;
  for (let y = 0; y < m.h; y++) if (m.data[(y * m.w + x) * 4 + 1] > 128) n++;
  return n;
}
function heightAt(m: NonNullable<ReturnType<typeof buildHotLayerMap>>, xMm: number): number {
  const x = Math.floor((xMm * PPM - m.x0) / m.cell);
  let h = 0;
  for (let y = 0; y < m.h; y++) h = Math.max(h, m.data[(y * m.w + x) * 4 + 2]);
  return h;
}

describe('bead endings', () => {
  const share = (skill: number, kind: string) => {
    let n = 0;
    for (let seed = 0; seed < 600; seed++) if (endKind(beadHand(skill), seed) === kind) n++;
    return n / 600;
  };

  it('a neat taper is the exception, and commoner for a better hand', () => {
    expect(share(0.5, 'neat')).toBeLessThan(0.25);
    expect(share(0.75, 'neat')).toBeGreaterThan(share(0.5, 'neat'));
    expect(share(0.75, 'neat')).toBeLessThan(0.5);
    expect(END_NEAT[0]).toBeLessThan(END_NEAT[2]);
  });

  it('a Weekend hand has every kind of ending, God-like only clean ones', () => {
    for (const k of ['neat', 'stub', 'curl', 'blob', 'string']) expect(share(0.5, k)).toBeGreaterThan(0.05);
    for (const k of ['curl', 'blob', 'string']) expect(share(1, k)).toBe(0);
  });
});

describe('paper on and under hot glue', () => {
  const piece = { rings: [square(25, 10, 45, 30)], pressing: 0.5 };

  it('is nothing without a piece', () => {
    const f = new GlueField({ width: 800, height: 400, pxPerMm: PPM });
    expect(pressField(f, undefined, 0, 0, 1)).toBeNull();
    expect(pressField(f, { above: [], below: [] }, 0, 0, 1)).toBeNull();
  });

  it('a piece on the glue spreads it wide and thin, most at the edge it is squeezed out of', () => {
    const plain = buildHotLayerMap([bead], PPM, 3)!;
    const pressed = buildHotLayerMap([bead], PPM, 3, 0.5, { above: [piece], below: [] })!;
    expect(widthAt(pressed, 35)).toBeGreaterThan(widthAt(plain, 35) * 1.3);
    expect(heightAt(pressed, 35)).toBeLessThan(heightAt(plain, 35));
    expect(widthAt(pressed, 46)).toBeGreaterThan(widthAt(plain, 46));
    // away from the piece the bead is untouched
    expect(widthAt(pressed, 18)).toBe(widthAt(plain, 18));
    expect(pressed.dome).toBeDefined();
    expect(plain.dome).toBeUndefined();
  });

  it('pressing harder squeezes more', () => {
    const soft = buildHotLayerMap([bead], PPM, 3, 0.5, { above: [{ ...piece, pressing: 0.1 }], below: [] })!;
    const hard = buildHotLayerMap([bead], PPM, 3, 0.5, { above: [{ ...piece, pressing: 1 }], below: [] })!;
    expect(widthAt(hard, 35)).toBeGreaterThan(widthAt(soft, 35));
  });

  it('glue laid on a piece keeps its shape and rides up over it', () => {
    const plain = buildHotLayerMap([bead], PPM, 3)!;
    const onTop = buildHotLayerMap([bead], PPM, 3, 0.5, { above: [], below: [piece] })!;
    expect(widthAt(onTop, 35)).toBe(widthAt(plain, 35));
    expect(heightAt(onTop, 35)).toBeGreaterThan(heightAt(plain, 35));
    expect(onTop.dome).toBeUndefined();
  });
});
