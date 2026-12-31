/** What is left of the pencil line (CUT-239): short, into the cut at an angle, rare on small pieces, none from the best hands. */
import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { packProject, unpackProject } from '../../project/zip';
import { paintRemains, remainAt, remainsOf } from '../templateLine';
import { rasterizePiece } from '../../build/rasterize';
import { cutPiece } from '..';
import { circleRing, lookFor, maskFromRings, MM, source } from './fixtures';

const keys = Array.from({ length: 600 }, (_, i) => i * 7919 + 3);
const share = (skill: number, mm: number): number => keys.filter((k) => remainsOf({ skill }, mm, k).length).length / keys.length;

describe('pencil remains', () => {
  it('a new card has the mark, it is saved and opened, and its pieces ask for remains only; an old card stays without', () => {
    const p = createProject();
    const l = createShapeLayer(p, 'heart', '#c23b33');
    expect(p.tracedAs).toBe(1);
    expect(unpackProject(packProject(p, [])).project.tracedAs).toBe(1);
    expect(resolveLook(p, l).paper.remains).toBe(true);
    delete p.tracedAs;
    expect('tracedAs' in unpackProject(packProject(p, [])).project).toBe(false);
    expect(resolveLook(p, l).paper).not.toHaveProperty('remains');
  });
  it('more from unsure hands, none from God-like, rare on small pieces', () => {
    expect(share(0, 300)).toBeGreaterThan(share(0.5, 300) * 1.5);
    expect(share(0.5, 300)).toBeGreaterThan(share(0.75, 300));
    expect(share(1, 300)).toBe(0);
    expect(share(0.5, 40)).toBeLessThan(share(0.5, 300) / 4);
  });
  it('each is short, begins off the paper and meets the edge at an angle', () => {
    for (const k of keys)
      for (const q of remainsOf({ skill: 0 }, 400, k)) {
        expect(q.long).toBeLessThanOrEqual(11);
        expect(remainAt(q, 0).in).toBeLessThan(0);
        // (the mean slope from where it begins to where it is furthest in: 5 degrees or more, so never a line beside the edge)
        const far = q.back ? q.long / 2 : q.long;
        expect((remainAt(q, q.back ? 0.5 : 1).in - remainAt(q, 0).in) / far).toBeGreaterThan(Math.tan((5 * Math.PI) / 180));
        expect(remainAt(q, 0.5).press).toBeGreaterThan(remainAt(q, 0).press);
      }
  });
  it('marks only a small stretch of a piece, near its edge', () => {
    const MM = 8, side = 100 * MM, rgba = new Uint8ClampedArray(side * side * 4).fill(255);
    const ring: [number, number][] = [[0, 0], [side, 0], [side, side], [0, side]];
    const seed = keys.find((k) => remainsOf({ skill: 0 }, 400, k).length)!;
    paintRemains(rgba, side, side, 0, 0, MM, [ring], 0, seed);
    let dark = 0;
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) {
        if (rgba[(y * side + x) * 4] > 235) continue;
        dark++;
        expect(Math.min(x, y, side - 1 - x, side - 1 - y) / MM).toBeLessThan(1.6);
      }
    expect(dark).toBeGreaterThan(20);
    // (never more than a few short pieces: under 40 mm of line in all, beside 400 mm of edge)
    expect(dark / (MM * MM)).toBeLessThan(40 * 0.35);
  });
  it('comes onto a built piece', () => {
    const look = lookFor('scissors', 0);
    const made = (remains: boolean, key: string) => {
      const l = { ...look, paper: { ...look.paper, type: 'construction' as const, ...(remains ? { remains: true as const } : {}) } };
      const src = source(maskFromRings([circleRing(400, 400, 370)], 800, 800), l, { key, originX: -100, originY: 60, outline: [circleRing(400, 400, 370)], fill: { kind: 'color', color: '#f2e9d8' } });
      const piece = rasterizePiece(src, cutPiece(src, MM), MM);
      return piece.albedo.data;
    };
    // (not every piece has any: of five large ones by unsure hands, some do)
    const marked = ['a', 'b', 'c', 'd', 'e'].map((k) => {
      const a = made(false, k), b = made(true, k);
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (a[i] - b[i] > 20) n++;
      return n;
    });
    expect(Math.max(...marked)).toBeGreaterThan(20);
  });
});
