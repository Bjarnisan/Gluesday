import { describe, expect, it } from 'vitest';
import { tapeHand } from '../tapeSkill';
import { paperFrayEdges, seamInTopFrame, tapeLongFray, tapeOverlap, type StripFrame } from '../tapeSeam';

const strip = (cx: number, cy: number, angle: number): StripFrame => ({ cx, cy, angle, lengthMm: 40, widthMm: 12 });

describe('tape overlap seam', () => {
  it('two crossing strips overlap by width squared; apart strips by nothing', () => {
    const o = tapeOverlap(strip(0, 0, 0), strip(0, 0, Math.PI / 2), 'clear', tapeHand(0.5));
    expect(o.areaMm2).toBeCloseTo(144, 3);
    expect(o.darken).toBeGreaterThan(0);
    const far = tapeOverlap(strip(0, 0, 0), strip(100, 0, 0), 'clear', tapeHand(0.5));
    expect(far.areaMm2).toBe(0);
    expect(far.darken).toBe(0);
  });
  it('a clumsier hand leaves a stronger seam', () => {
    const a = tapeOverlap(strip(0, 0, 0), strip(0, 0, 1), 'masking', tapeHand(0));
    const b = tapeOverlap(strip(0, 0, 0), strip(0, 0, 1), 'masking', tapeHand(0.75));
    expect(a.darken).toBeGreaterThan(b.darken);
  });
});

describe('seam shader inputs', () => {
  it('puts the under strip in the top strip frame', () => {
    const u = seamInTopFrame(strip(10, 0, 0), strip(10, 5, Math.PI / 2));
    expect(u.dx).toBeCloseTo(0, 6);
    expect(u.dy).toBeCloseTo(5, 6);
    expect(u.cos).toBeCloseTo(0, 6);
    expect(u.sin).toBeCloseTo(1, 6);
    expect([u.hl, u.hw]).toEqual([20, 6]);
    const r = seamInTopFrame(strip(0, 0, Math.PI / 2), strip(5, 0, Math.PI / 2));
    expect(r.dx).toBeCloseTo(0, 6);
    expect(r.dy).toBeCloseTo(-5, 6);
  });
});

describe('paper fray edges for the tape pass', () => {
  const out = (e: NonNullable<ReturnType<typeof paperFrayEdges>>) => e.edges.map((x) => x!.off.reduce((a, b) => Math.min(a, b), 0));
  it('masking and washi fray outward (negative offsets, no threads); none at God-like or for other kinds', () => {
    expect(paperFrayEdges('masking', 60, 3, 0)).toBeNull();
    expect(paperFrayEdges('clear', 60, 3, 2)).toBeNull();
    expect(paperFrayEdges('duct', 60, 3, 2)).toBeNull();
    const e = paperFrayEdges('washi', 60, 3, 2.4)!;
    expect(e.n).toBeGreaterThan(0);
    expect(out(e).every((m) => m < 0 && m >= -0.5)).toBe(true);
    expect(e.edges[0]!.fib.every((f) => f === 0)).toBe(true);
    expect(Array.from(e.edges[0]!.off)).not.toEqual(Array.from(e.edges[1]!.off));
  });
});

describe('tape long-edge fray', () => {
  it('only paper tapes fray; none at God-like; more at Daycare; deterministic', () => {
    const sum = (a: Float32Array) => a.reduce((x, y) => x + y, 0);
    expect(sum(tapeLongFray('clear', 60, 3, tapeHand(0)))).toBe(0);
    expect(sum(tapeLongFray('masking', 60, 3, tapeHand(1)))).toBe(0);
    const day = tapeLongFray('masking', 60, 3, tapeHand(0));
    expect(sum(day)).toBeGreaterThan(sum(tapeLongFray('masking', 60, 3, tapeHand(0.75))));
    expect(Array.from(tapeLongFray('masking', 60, 3, tapeHand(0)))).toEqual(Array.from(day));
  });
});
