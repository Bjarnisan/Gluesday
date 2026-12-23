import { describe, expect, it } from 'vitest';
import { cutPiece } from '..';
import { rasterizePiece, signedDistance } from '../../build/rasterize';
import type { CutResult } from '../../build/types';
import { circleRing, lookFor, maskFromRings, MM, source, treeSource } from './fixtures';

describe('rasterizePiece', () => {
  it('signed distance of a disc is exact', () => {
    const w = 300, h = 260, cx = 140.3, cy = 120.7, r = 80;
    const sdf = signedDistance([circleRing(cx, cy, r, 2000)], w, h, 0, 0, 1000);
    let maxErr = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        maxErr = Math.max(maxErr, Math.abs(sdf[y * w + x] - d));
      }
    // polygonal circle (2000 segments) differs from the true circle by < 0.01 px
    expect(maxErr).toBeLessThan(0.25);
  });

  it('signed distance is exact for a large rect too (coarse propagation path)', () => {
    const w = 900, h = 700;
    const ring: [number, number][] = [
      [100, 100],
      [800, 100],
      [800, 600],
      [100, 600],
    ];
    const sdf = signedDistance([ring], w, h, 0, 0, 1000);
    let maxErr = 0, maxFar = 0;
    for (let y = 0; y < h; y += 3)
      for (let x = 0; x < w; x += 3) {
        const px = x + 0.5, py = y + 0.5;
        const dx = Math.max(100 - px, 0, px - 800), dy = Math.max(100 - py, 0, py - 600);
        const inside = px > 100 && px < 800 && py > 100 && py < 600;
        const d = inside ? Math.min(px - 100, 800 - px, py - 100, 600 - py) : -Math.hypot(dx, dy);
        const err = Math.abs(sdf[y * w + x] - d);
        // exact near the edge (shading uses gradients there); far field within ~1 px
        if (Math.abs(d) < 15) maxErr = Math.max(maxErr, err);
        else maxFar = Math.max(maxFar, err);
      }
    expect(maxErr).toBeLessThan(0.2);
    expect(maxFar).toBeLessThan(1.5);
  });

  it('builds fields, pads the rect and hashes deterministically', () => {
    const src = treeSource(30, lookFor('scissors', 0.5));
    const cut = cutPiece(src, MM);
    const a = rasterizePiece(src, cut, MM);
    const b = rasterizePiece(src, cut, MM);
    expect(a.version).toBe(b.version);
    expect(a.fields.length).toBe(a.width * a.height * 4);
    expect(a.pad).toBeGreaterThanOrEqual(Math.floor(8 * MM));
    // border is outside, clamped to -pad
    expect(a.fields[0]).toBeCloseTo(-a.pad, 3);
    // centre of the tree is inside
    const k = (Math.floor(a.height / 2) * a.width + Math.floor(a.width / 2)) * 4;
    expect(a.fields[k]).toBeGreaterThan(0);
    // lift in 0..1, flaps 0..1
    for (let i = 0; i < a.fields.length; i += 4) {
      if (a.fields[i + 3] < 0 || a.fields[i + 3] > 1 || a.fields[i + 1] < 0 || a.fields[i + 1] > 1) throw new Error('field out of range');
    }
    // rings are layer-local
    expect(a.rings[0][0][0]).toBeCloseTo(cut.rings[0][0][0] + src.originX, 6);
    // the version changes with the seed
    const src2 = treeSource(30, lookFor('scissors', 0.5, { seed: 3 }));
    const c = rasterizePiece(src2, cutPiece(src2, MM), MM);
    expect(c.version).not.toBe(a.version);
  });

  it('subtracts slits and marks them in B; creases and flaps in B / G', () => {
    const W = Math.ceil(40 * MM);
    const mask = maskFromRings([circleRing(W / 2, W / 2, 12 * MM)], W, W);
    const src = source(mask, lookFor('knife', 1));
    const ring = circleRing(W / 2, W / 2, 13 * MM, 720);
    const slitPts: [number, number][] = [
      [W / 2 + 13 * MM + 1, W / 2],
      [W / 2 + 9 * MM, W / 2],
    ];
    const cut: CutResult = {
      rings: [ring],
      slits: [{ points: slitPts, widthPx: 2 }],
      creases: [{ a: [W / 2 - 8 * MM, W / 2 - 5 * MM], b: [W / 2 - 8 * MM, W / 2 + 5 * MM], strength: 1 }],
      flaps: [
        [
          [W / 2, W / 2 - 13 * MM],
          [W / 2 + 5 * MM, W / 2 - 18 * MM],
          [W / 2 + 6 * MM, W / 2 - 11 * MM],
        ],
      ],
    };
    const p = rasterizePiece(src, cut, MM);
    const at = (x: number, y: number) => {
      const i = Math.floor(x) - (p.x - src.originX), j = Math.floor(y) - (p.y - src.originY);
      return Array.from(p.fields.subarray((j * p.width + i) * 4, (j * p.width + i) * 4 + 4));
    };
    // on the slit (inside the disc) the paper is cut
    const s = at(W / 2 + 11 * MM, W / 2);
    expect(s[0]).toBeLessThan(0.5);
    expect(s[2]).toBeGreaterThan(0.5);
    // crease darkens B at its centre line
    expect(at(W / 2 - 8 * MM, W / 2)[2]).toBeGreaterThan(0.5);
    // flap interior is in G and in coverage
    const f = at(W / 2 + 3.5 * MM, W / 2 - 14 * MM);
    expect(f[1]).toBeGreaterThan(0.5);
    expect(f[0]).toBeGreaterThan(0);
    expect(f[3]).toBeGreaterThan(0);
  });

  it('a lifted part has no jumps in its slope: its light would show the cells it is made of as squares', () => {
    // (a perfect hand: no corner stamped on top)
    const look = lookFor('scissors', 1);
    look.glue = { type: 'none', amount: 0, mess: 0, lift: 0.8 };
    const src = treeSource(30, look), mm = 20, p = rasterizePiece(src, cutPiece(src, mm), mm), w = p.width, A = (k: number): number => p.fields[4 * k + 3];
    let steep = 0, jump = 0;
    for (let y = 1; y < p.height - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (p.fields[4 * k] < 2) continue;
        for (const d of [1, w]) {
          steep = Math.max(steep, Math.abs(A(k + d) - A(k)));
          jump = Math.max(jump, Math.abs(A(k + d) - 2 * A(k) + A(k - d)));
        }
      }
    expect(steep).toBeGreaterThan(0.001);
    expect(jump / steep).toBeLessThan(0.3);
  });

  it('glue type changes lift: none lifts, foam pads do not', () => {
    const lookNone = lookFor('scissors', 0.8);
    lookNone.glue = { type: 'none', amount: 0, mess: 0, lift: 0.8 };
    const lookFoam = lookFor('scissors', 0.8);
    lookFoam.glue = { type: 'foam-pads', amount: 1, mess: 0, lift: 0.8 };
    const sum = (look: typeof lookNone) => {
      const src = treeSource(30, look);
      const p = rasterizePiece(src, cutPiece(src, MM), MM);
      let s = 0;
      for (let i = 3; i < p.fields.length; i += 4) s += p.fields[i];
      return s;
    };
    expect(sum(lookNone)).toBeGreaterThan(1000);
    expect(sum(lookFoam)).toBe(0);
  });
});
