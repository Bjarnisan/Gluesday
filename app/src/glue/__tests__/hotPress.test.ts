import { describe, expect, it } from 'vitest';
import { GlueField } from '../field';
import { endKind } from '../hotEnds';
import { pressField, stepProfile, type PressPiece } from '../hotPress';
import { noise2, smoothstep } from '../noise';
import { edt } from '../sdf';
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

  it('a worked end is common at every human level, less so for a better hand (task model)', () => {
    expect(share(0, 'plain')).toBeLessThan(0.15);
    expect(share(0.5, 'plain')).toBeGreaterThan(share(0, 'plain'));
    expect(share(0.75, 'plain')).toBeGreaterThan(share(0.5, 'plain'));
    expect(share(0.75, 'plain')).toBeLessThan(0.65);
  });

  it('a Weekend hand has every kind of ending, God-like none of them', () => {
    for (const k of ['stub', 'peak', 'curl', 'blob']) expect(share(0.5, k)).toBeGreaterThan(0.05);
    expect(share(1, 'plain')).toBe(1);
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

  // the bead runs from x = 10 to 55 mm, the piece stands from 25 to 45 mm
  const path: [number, number][] = [[10, 20], [55, 20]];
  const profile = (mm: number, skill = 0.5) => stepProfile(path, [{ ...piece, mm }], 0, 0, skill)!;
  const at = (xMm: number) => Math.round((xMm - 10) / 0.25);

  it('going up a step squishes the bead lower and wider, going down stretches it thinner and narrower', () => {
    const p = profile(2);
    expect(p.widen[at(26)]).toBeGreaterThan(1.3);
    expect(p.thick[at(26)]).toBeLessThan(0.8);
    expect(p.widen[at(46)]).toBeLessThan(0.75);
    expect(p.thick[at(46)]).toBeLessThan(1);
    // untouched before the step, and recovering after it
    expect(p.widen[at(18)]).toBeCloseTo(1, 5);
    expect(p.widen[at(40)]).toBeLessThan(p.widen[at(27)]);
    // it hangs over the edge before it comes down
    expect(p.base[at(45.5)]).toBeGreaterThan(0.5);
    expect(p.base[at(54)]).toBe(0);
  });

  it('the effect grows with the step and a better hand recovers sooner', () => {
    expect(profile(0.2).widen[at(26)]).toBeLessThan(1.15);
    expect(profile(2).widen[at(26)]).toBeGreaterThan(profile(0.2).widen[at(26)]);
    expect(profile(2, 0.75).widen[at(33)]).toBeLessThan(profile(2, 0).widen[at(33)]);
  });

  it('glue laid on a piece is wider just after the up step, makes no dome, and is unchanged before it', () => {
    const plain = buildHotLayerMap([bead], PPM, 3)!;
    const onTop = buildHotLayerMap([bead], PPM, 3, 0.5, { above: [], below: [{ ...piece, mm: 2 }] })!;
    expect(widthAt(onTop, 27)).toBeGreaterThan(widthAt(plain, 27));
    expect(widthAt(onTop, 47)).toBeLessThan(widthAt(plain, 47));
    expect(widthAt(onTop, 18)).toBe(widthAt(plain, 18));
    expect(onTop.dome).toBeUndefined();
  });
});

/** How it was done until 27 Dec 2026, over the whole field for every piece: slow, and what the quick way must equal. */
/** Signed distance (mm, + inside) to a ring set on the field's cells. */
function wholeField(f: GlueField, rings: [number, number][][]): Float32Array {
  const n = f.w * f.h;
  const inside = new Uint8Array(n);
  const xs: number[] = [];
  for (let j = 0; j < f.h; j++) {
    const y = f.Y(j);
    xs.length = 0;
    for (const r of rings)
      for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
        const [xa, ya] = r[p], [xb, yb] = r[i];
        if (ya > y !== yb > y) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya));
      }
    xs.sort((a, b) => a - b);
    for (let s = 0; s + 1 < xs.length; s += 2) {
      const i0 = Math.max(0, Math.ceil((xs[s] - f.X(0)) / f.mm)), i1 = Math.min(f.w - 1, Math.floor((xs[s + 1] - f.X(0)) / f.mm));
      for (let i = i0; i <= i1; i++) inside[j * f.w + i] = 1;
    }
  }
  const out = new Uint8Array(n);
  let any = false;
  for (let k = 0; k < n; k++) {
    out[k] = inside[k] ? 0 : 1;
    if (inside[k]) any = true;
  }
  const sd = new Float32Array(n).fill(-1e3);
  if (!any) return sd;
  const toIn = edt(inside, f.w, f.h).dist2, toOut = edt(out, f.w, f.h).dist2;
  for (let k = 0; k < n; k++) sd[k] = (inside[k] ? Math.sqrt(toOut[k]) - 0.5 : 0.5 - Math.sqrt(toIn[k])) * f.mm;
  return sd;
}
function pressedBefore(f: GlueField, above: PressPiece[], ox: number, oy: number, seed: number): { widen: Float32Array; round: Float32Array; under: Float32Array } {
  const n = f.w * f.h, P = { widen: new Float32Array(n).fill(1), round: new Float32Array(n).fill(1), under: new Float32Array(n) };
  for (const piece of above) {
    const sd = wholeField(f, piece.rings.map((r) => r.map(([x, y]) => [x - ox, y - oy] as [number, number])));
    const spread = 0.35 + 0.7 * Math.max(0, Math.min(1, piece.pressing));
    for (let k = 0; k < n; k++) {
      const d = sd[k];
      if (d < -5) continue;
      const x = f.X(k % f.w), y = f.Y(Math.floor(k / f.w)), bulge = spread * (0.5 + 0.35 * noise2(x * 0.25, y * 0.25, seed)), t = smoothstep(0, 1.6, d);
      P.widen[k] = Math.max(P.widen[k], d > 0 ? 1 + bulge + (spread - bulge) * t : 1 + bulge * Math.exp(-((d / 1.7) ** 2)));
      if (d > 0) { P.round[k] = Math.min(P.round[k], 1 - (spread / (1 + spread)) * t); P.under[k] = Math.max(P.under[k], smoothstep(0, 0.6, d)); }
    }
  }
  return P;
}

describe('pieces pressed on hot glue, only looked at where they are', () => {
  const box = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const round = (x: number, y: number, r: number, n = 37): [number, number][] => Array.from({ length: n }, (_, i) => [x + r * Math.cos((2 * Math.PI * i) / n) * (1 + 0.2 * Math.sin(5 * i)), y + r * Math.sin((2 * Math.PI * i) / n)]);
  const unlike = (a: Float32Array, b: Float32Array): number => { const p = new Uint32Array(a.buffer), q = new Uint32Array(b.buffer); let n = Math.abs(p.length - q.length); for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) n++; return n; };
  it('is bit for bit the same as over the whole field', () => {
    for (const mm of [0.1, 0.23, 0.5]) {
      const f = new GlueField({ width: Math.round(48 * PPM), height: Math.round(31 * PPM), pxPerMm: PPM, cellMm: mm });
      const sets: [number, number][][][] = [
        [box(10, 8, 12, 9)], [box(-6, -4, 20, 12)], [box(40, 20, 30, 30)], [box(-10, -10, 90, 90)],   // inside, over a corner, over the other, over all of it
        [box(60, 5, 8, 8)], [box(47.99, 3, 9, 9)], [box(5, 5, 0.02, 0.02)], [box(-4, 9, 3.9, 6)],      // beside it, just touching, smaller than a cell, just outside
        [round(20, 15, 9), round(20, 15, 4)], [round(8, 8, 5), round(30, 20, 7)],                      // with a hole, in two parts
        [box(3, 14, 42, 0.4)],
      ];
      const above = sets.map((rings, i): PressPiece => ({ rings, pressing: (i % 5) / 4 }));
      for (const some of [...above.map((p) => [p]), above.filter((_, i) => i !== 3), above]) {
        const was = pressedBefore(f, some, 0.37, -0.21, 5), is = pressField(f, { above: some, below: [] }, 0.37, -0.21, 5)!;
        expect(unlike(is.widen, was.widen)).toBe(0);
        expect(unlike(is.round, was.round)).toBe(0);
        expect(unlike(is.under, was.under)).toBe(0);
      }
    }
  });
});
